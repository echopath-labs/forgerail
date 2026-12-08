import { randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  absolutePath,
  content,
  contentLimit,
  decodePinned,
  identifier,
  inputText,
  isStandardId,
  pinned,
  revision,
  standard,
} from "./practice-content.mjs";
import { hash, json } from "./project-state.mjs";

const libraryKind = "forgerail-practice-library";
const librarySchemaVersion = "1.0";
const lockTimeoutMs = 5000;
const isPosixOwnerCheck = process.platform !== "win32" && typeof process.getuid === "function";

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function assertPrivateDir(path, expectedUid) {
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Error("use a private owner-only library directory");
  if (isPosixOwnerCheck && (stat.uid !== expectedUid || (stat.mode & 0o077) !== 0))
    throw new Error("use a private owner-only library directory");
  return stat;
}

function assertPrivateFile(path, expectedUid, { optional = false } = {}) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) {
    if (optional) return null;
    throw new Error("practice library file unavailable");
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
    throw new Error("unsafe library file");
  if (isPosixOwnerCheck && (stat.uid !== expectedUid || (stat.mode & 0o077) !== 0))
    throw new Error("unsafe library file");
  if (stat.size > contentLimit * 2) throw new Error("oversized library file");
  return stat;
}

function readPrivateText(path, expectedUid) {
  assertPrivateFile(path, expectedUid);
  return readFileSync(path, "utf8");
}

function writePrivateAtomic(path, text) {
  const dir = dirname(path);
  const tmp = join(dir, `.tmp-${process.pid}-${randomBytes(6).toString("hex")}`);
  let fd;
  try {
    fd = openSync(tmp, "wx", 0o600);
    writeFileSync(fd, text, "utf8");
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(tmp, path);
  } catch (error) {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {}
    }
    try {
      unlinkSync(tmp);
    } catch {}
    throw error;
  }
}

function withLibraryLock(directory, fn) {
  const lockPath = join(directory, ".library.lock");
  const deadline = Date.now() + lockTimeoutMs;
  let acquired = false;
  while (!acquired) {
    try {
      const fd = openSync(lockPath, "wx", 0o600);
      try {
        writeFileSync(fd, json({ pid: process.pid, createdAt: new Date().toISOString() }), "utf8");
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      acquired = true;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      if (Date.now() >= deadline) throw new Error("practice library is busy; inspect .library.lock and confirm all writers have stopped before manually removing a stale lock");
      sleepMs(25);
    }
  }
  try {
    return fn();
  } finally {
    try {
      unlinkSync(lockPath);
    } catch {}
  }
}

export function assertOutsideWorktrees(directory) {
  for (let path = directory; ; path = dirname(path)) {
    if (existsSync(join(path, ".git")))
      throw new Error("keep the personal library outside project worktrees");
    if (dirname(path) === path) break;
  }
}

export function ensureLibrary(directory, write) {
  absolutePath(directory);
  assertOutsideWorktrees(directory);
  if (write && !existsSync(directory)) mkdirSync(directory, { mode: 0o700 });
  const expectedUid = isPosixOwnerCheck ? process.getuid() : null;
  assertPrivateDir(directory, expectedUid);

  const markerPath = join(directory, "library.json");
  const legacySqlitePath = join(directory, "practices.sqlite");
  const draftsDir = join(directory, "drafts");
  const revisionsDir = join(directory, "revisions");

  if (!existsSync(markerPath) && existsSync(legacySqlitePath)) {
    throw new Error(
      "legacy SQLite practice library detected; initialize a new managed Markdown library directory"
    );
  }

  const fresh = write && !existsSync(markerPath);
  if (fresh) {
    try {
      if (!existsSync(draftsDir)) mkdirSync(draftsDir, { mode: 0o700 });
      if (!existsSync(revisionsDir)) mkdirSync(revisionsDir, { mode: 0o700 });
      writePrivateAtomic(
        markerPath,
        json({ schemaVersion: librarySchemaVersion, kind: libraryKind })
      );
    } catch (error) {
      try {
        unlinkSync(markerPath);
      } catch {}
      throw error;
    }
  }

  let marker;
  try {
    marker = JSON.parse(readPrivateText(markerPath, expectedUid));
  } catch {
    throw new Error("unknown practice library or unsupported schema");
  }
  if (marker?.kind !== libraryKind || marker?.schemaVersion !== librarySchemaVersion)
    throw new Error("unknown practice library or unsupported schema");

  assertPrivateDir(draftsDir, expectedUid);
  assertPrivateDir(revisionsDir, expectedUid);
  return { directory, expectedUid, draftsDir, revisionsDir };
}

function revisionPath(lib, id, digest) {
  return join(lib.revisionsDir, id, `${revision(digest)}.json`);
}

function draftMetaPath(lib, id) {
  return join(lib.draftsDir, `${id}.meta.json`);
}

function draftMarkdownPath(lib, id) {
  return join(lib.draftsDir, `${id}.md`);
}

function readDraftMeta(lib, id) {
  identifier(id);
  const path = draftMetaPath(lib, id);
  if (!assertPrivateFile(path, lib.expectedUid, { optional: true })) return null;
  const meta = JSON.parse(readFileSync(path, "utf8"));
  if (meta?.id !== id || typeof meta?.currentRevision !== "string")
    throw new Error("corrupt practice draft metadata");
  revision(meta.currentRevision);
  return meta;
}

function readRevision(lib, id, digest) {
  identifier(id);
  const rev = revision(digest);
  const idDir = join(lib.revisionsDir, id);
  if (!existsSync(idDir)) throw new Error("practice revision unavailable");
  assertPrivateDir(idDir, lib.expectedUid);
  const path = revisionPath(lib, id, rev);
  if (!assertPrivateFile(path, lib.expectedUid, { optional: true }))
    throw new Error("practice revision unavailable");
  const body = readFileSync(path, "utf8");
  const value = decodePinned(body, rev);
  if (value.id !== id) throw new Error("practice identity mismatch");
  return pinned(value);
}

function readDraftState(lib, id) {
  const meta = readDraftMeta(lib, id);
  if (!meta) {
    if (lstatSync(draftMarkdownPath(lib, id), { throwIfNoEntry: false }))
      throw new Error("draft metadata missing; preserve the existing Markdown before recovery");
    return null;
  }
  const record = readRevision(lib, id, meta.currentRevision);
  const mdPath = draftMarkdownPath(lib, id);
  let workingMarkdown = record.content.markdown;
  let dirty = false;
  if (assertPrivateFile(mdPath, lib.expectedUid, { optional: true })) {
    workingMarkdown = readFileSync(mdPath, "utf8");
    dirty = workingMarkdown !== record.content.markdown;
  }
  return { meta, record, dirty, workingMarkdown };
}

function lookup(lib, id, digest) {
  identifier(id);
  if (digest) return readRevision(lib, id, digest);
  const state = readDraftState(lib, id);
  if (!state) throw new Error("practice revision unavailable");
  if (state.dirty) {
    return {
      ...state.record,
      draftDirty: true,
      workingMarkdown: state.workingMarkdown,
      workingDigest: hash(state.workingMarkdown),
    };
  }
  return state.record;
}

function listEntries(lib) {
  const names = readdirSync(lib.draftsDir)
    .filter((name) => name.endsWith(".meta.json"))
    .sort();
  return names.map((name) => {
    const id = name.slice(0, -".meta.json".length);
    const state = readDraftState(lib, id);
    if (!state) throw new Error("practice revision unavailable");
    return {
      id: state.record.content.id,
      revision: state.record.revision,
      title: state.record.content.title,
      purpose: state.record.content.purpose,
      applicability: state.record.content.applicability,
      origin: state.record.content.origin,
      dirty: state.dirty,
    };
  });
}

function persistRevision(lib, id, value) {
  const record = pinned(value);
  const serialized = json(value);
  const idDir = join(lib.revisionsDir, id);
  if (!existsSync(idDir)) mkdirSync(idDir, { mode: 0o700 });
  assertPrivateDir(idDir, lib.expectedUid);
  const revFile = revisionPath(lib, id, record.revision);
  if (existsSync(revFile)) {
    const existing = readPrivateText(revFile, lib.expectedUid);
    if (existing !== serialized) throw new Error("immutable revision collision");
  } else {
    writePrivateAtomic(revFile, serialized);
  }
  // Verify written immutable snapshot before updating draft pointers.
  readRevision(lib, id, record.revision);
  writePrivateAtomic(draftMarkdownPath(lib, id), value.markdown);
  writePrivateAtomic(
    draftMetaPath(lib, id),
    json({
      id: value.id,
      purpose: value.purpose,
      title: value.title,
      applicability: value.applicability,
      naming: value.naming,
      origin: value.origin,
      currentRevision: record.revision,
    })
  );
  return record;
}

export function fixed(options, root) {
  if (isStandardId(options.id)) {
    const record = pinned(standard(root, options.id));
    if (record.revision !== options.revision) throw new Error("official revision mismatch");
    return record;
  }
  const lib = ensureLibrary(options.library, false);
  return readRevision(lib, options.id, revision(options.revision));
}

export function manage(action, o, root) {
  if (o.file && !o.file.toLowerCase().endsWith(".md"))
    throw new Error("practice guidance currently supports local Markdown (.md)");
  const write = ["create", "import", "derive", "edit"].includes(action);
  const lib = ensureLibrary(o.library, write);
  if (action === "list") return listEntries(lib);
  if (action === "inspect") return lookup(lib, o.id, o.revision);
  if (action === "diff") {
    const before = readRevision(lib, o.id, revision(o.base)).content;
    const after = readRevision(lib, o.id, revision(o.revision)).content;
    const changes = Object.fromEntries(
      Object.keys(before)
        .filter((key) => json(before[key]) !== json(after[key]))
        .map((key) => [key, { before: before[key], after: after[key] }])
    );
    return { id: o.id, base: o.base, revision: o.revision, changes };
  }
  identifier(o.id);
  if (o.id.startsWith("standard.")) throw new Error("official identifiers are reserved");
  return withLibraryLock(lib.directory, () => {
    const headState = readDraftState(lib, o.id);
    let base = null;
    let origin = { kind: action === "import" ? "imported" : "original" };
    let markdown = null;
    if (action === "edit") {
      if (!headState || headState.record.revision !== revision(o.base))
        throw new Error("stale draft; inspect the current revision");
      base = headState.record.content;
      origin = base.origin;
      if (o.file) {
        markdown = inputText(o.file);
        const externalChanged = o["working-digest"] !== undefined
          ? hash(headState.workingMarkdown) !== o["working-digest"]
          : headState.dirty && markdown !== headState.workingMarkdown;
        if (externalChanged)
          throw new Error("stale draft; external Markdown changed; inspect the working draft");
      } else if (headState.dirty) {
        markdown = headState.workingMarkdown;
      } else {
        markdown = base.markdown;
      }
    } else {
      if (headState) throw new Error("practice already exists");
      if (action === "derive") {
        const parent = isStandardId(o.parent)
          ? pinned(standard(root, o.parent))
          : readRevision(lib, o.parent, revision(o.base));
        if (parent.revision !== revision(o.base)) throw new Error("parent revision mismatch");
        base = parent.content;
        origin = { kind: "derived", parent: base.id, revision: parent.revision };
      }
      markdown = o.file ? inputText(o.file) : base?.markdown;
    }
    const value = content({
      id: o.id,
      purpose: base?.purpose ?? o.purpose,
      title: o.title ?? base?.title,
      applicability: o.applicability ?? base?.applicability,
      markdown,
      naming: o.naming ? JSON.parse(inputText(o.naming)) : base?.naming,
      origin,
    });
    return persistRevision(lib, o.id, value);
  });
}
