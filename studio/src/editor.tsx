import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { connectWebStudio } from './web-bridge';
import { catalogTranslations, operationLabels } from './catalog-translations';

connectWebStudio();

type Naming = {
  prefixes: {
    feature: string[];
    fix: string[];
    maintenance: string[];
    documentation: string[];
  };
};

type Origin =
  | { kind: 'standard'; version: string; source: string }
  | { kind: 'derived'; parent: string; revision: string }
  | { kind: 'original' | 'imported' };

type StandardItem = {
  id: string;
  purpose: string;
  category: 'core' | 'pack';
  title: string;
  displayNameZh: string;
  applicability: string;
  summaryZh: string;
  customizableZh: string[];
  guardrailsZh: string[];
  reference: string;
  defaultOperation: string;
  operations: string[];
  withNaming: boolean;
  revision: string;
};

type LibraryItem = {
  id: string;
  revision: string;
  title: string;
  purpose: string;
  applicability: string;
  origin?: Origin;
  dirty?: boolean;
};

type PracticeContent = {
  id: string;
  purpose: string;
  title: string;
  applicability: string;
  markdown: string;
  naming: Naming | null;
  origin?: Origin;
};

type PracticeRecord = {
  revision: string;
  content: PracticeContent;
  catalog?: Omit<StandardItem, 'revision'>;
  draftDirty?: boolean;
  workingMarkdown?: string;
  workingDigest?: string;
};

type ActiveSummary = {
  baselineOperations?: Record<string, string[]>;
  branchPrefixes?: Record<string, Naming["prefixes"] | null>;
  valid: boolean;
  status: string;
  reason?: string;
  message?: string;
  practices?: Array<{
    id: string;
    purpose: string;
    operation: string;
    revision: string;
    title: string;
    prefixes?: Naming["prefixes"];
    ruleSummary?: string;
    replacesReference?: string;
  }>;
  unresolvedSelections?: Array<{
    purpose: string;
    operation: string | null;
    reason: string;
  }>;
};

type NamingReview = { namingBefore?: Naming | null; namingAfter?: Naming | null };
type AdoptPlan = NamingReview & {
  workspace: string;
  operation: string;
  purpose: string;
  previous: string | null;
  selected: string | null;
  replacesReference?: string;
  higherPriorityNaming?: { prefixes?: unknown; sources?: string[] };
  planDigest: string;
  confirmation: string;
  changes: Array<NamingReview & {operation: string; previous: string | null; selected: string; before: string; after: string; higherPriorityNaming?: unknown}>;
};

type Readiness = { binding: string; version: string | null; supportsPracticeSelection: boolean; cliOnPath: boolean };
type ProjectStatus = { active: ActiveSummary | null; readiness: Readiness | null };

type BootstrapData = ProjectStatus & {
  library: string;
  workspace: string | null;
  defaultOperation: string | null;
  initialId: string | null;
  standards: StandardItem[];
  libraryItems: LibraryItem[];
};

declare global {
  interface Window {
    studio: {
      nativePicker: boolean;
      setLanguage(language: Language): Promise<void>;
      readActive(payload: {purpose: string; operation: string; revision: string}): Promise<PracticeRecord>;
      copySetupGuidance(): Promise<void>;
      bootstrap(): Promise<BootstrapData>;
      listStandards(): Promise<StandardItem[]>;
      readStandard(id: string): Promise<PracticeRecord>;
      listLibrary(): Promise<LibraryItem[]>;
      readPractice(id: string): Promise<PracticeRecord>;
      create(payload: {id: string; purpose: string; title: string; applicability: string; markdown: string}): Promise<PracticeRecord>;
      derive(payload: {
        parent: string;
        base: string;
        id: string;
        title?: string;
        markdown?: string;
        naming?: Naming | null;
      }): Promise<PracticeRecord>;
      save(payload: {
        workingDigest?: string;
        id: string;
        base: string;
        markdown?: string;
        title?: string;
        applicability?: string;
        naming?: Naming | null;
      }): Promise<PracticeRecord>;
      pickLibrary(raw?: string): Promise<{ library: string; libraryItems: LibraryItem[] } | null>;
      pickWorkspace(raw?: string): Promise<{ workspace: string } & ProjectStatus | null>;
      workspaceStatus(): Promise<ProjectStatus>;
      previewAdopt(payload: {
        id: string;
        revision: string;
        operation: string;
        operations?: string[];
        isStandard: boolean;
      }): Promise<AdoptPlan>;
      applyAdopt(confirmation: string): Promise<{ receiptPath: string; result: unknown; active: ActiveSummary }>;
      previewWithdraw(payload: { purpose: string; operation: string }): Promise<AdoptPlan>;
      applyWithdraw(digest: string): Promise<{ result: unknown; active: ActiveSummary }>;
    };
  }
}

type MarkdownProps = { text: string; standards: StandardItem[]; navigate: (id: string) => void; busy: boolean };

function MarkdownView({ text, standards, navigate, busy }: MarkdownProps) {
  function renderInline(value: string): React.ReactNode[] {
    const tokens = value.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^\s)]+\))/g);
    return tokens.map((part, idx) => {
      const link = /^\[([^\]]+)\]\(([^\s)]+)\)$/.exec(part);
      if (link) {
        const [, label, target] = link;
        const local = target.split('#')[0].replace(/^\.\//, '');
        const standard = standards.find(item => {
          const name = item.reference.split('/').pop();
          return local === item.reference || local === name || local === 'references/' + name;
        });
        if (standard) return <button key={idx} className="reference-link" disabled={busy}
          onClick={() => navigate(standard.id)}>{label}</button>;
        return <span key={idx} title={target}>{label} ({target})</span>;
      }
      if (/^\*[^*]+\*$/.test(part)) return <em key={idx}>{part.slice(1, -1)}</em>;
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return <code key={idx}>{part.slice(1, -1)}</code>;
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  }

  function renderBlocks() {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const nodes: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      // Fenced code block
      const fence = line.match(/^(`{3,}|~{3,})(.*)$/);
      if (fence) {
        const marker = fence[1][0];
        const len = fence[1].length;
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !new RegExp(`^${marker}{${len},}\\s*$`).test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        nodes.push(
          <pre key={key++}>
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
        continue;
      }
      // Heading
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        const level = heading[1].length;
        const content = renderInline(heading[2]);
        const Tag = (`h${Math.min(level, 4)}` as 'h1' | 'h2' | 'h3' | 'h4');
        nodes.push(<Tag key={key++}>{content}</Tag>);
        i++;
        continue;
      }
      // Table
      if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
        const splitRow = (row: string) =>
          row
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map(cell => cell.trim());
        const headers = splitRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        nodes.push(
          <table key={key++}>
            <thead>
              <tr>
                {headers.map((cell, ci) => (
                  <th key={ci}>{renderInline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderInline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
        continue;
      }
      // Blockquote
      if (/^>\s?/.test(line)) {
        const quoteLines: string[] = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        nodes.push(<blockquote key={key++}>{renderInline(quoteLines.join(' '))}</blockquote>);
        continue;
      }
      if (/^\s*---+\s*$/.test(line)) {
        nodes.push(<hr key={key++} />);
        i++;
        continue;
      }
      const marker = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
      if (marker.test(line)) {
        function list(depth: number): React.ReactNode {
          const first = marker.exec(lines[i])!;
          const ordered = /^\d/.test(first[2]);
          const indent = first[1].length;
          const items: React.ReactNode[] = [];
          while (i < lines.length) {
            const item = marker.exec(lines[i]);
            if (!item || item[1].length < indent || /^\d/.test(item[2]) !== ordered) break;
            i++;
            const children: React.ReactNode[] = [];
            while (depth < 32 && i < lines.length) {
              const next = marker.exec(lines[i]);
              if (!next || next[1].length <= indent) break;
              children.push(list(depth + 1));
            }
            items.push(<li key={key++}>{renderInline(item[3])}{children}</li>);
          }
          return ordered ? <ol key={key++} start={parseInt(first[2], 10)}>{items}</ol>
            : <ul key={key++}>{items}</ul>;
        }
        nodes.push(list(0));
        continue;
      }
      // Paragraph
      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\s*---+\s*$/.test(lines[i]) &&
        !/^(#{1,6}\s+|`{3,}|~{3,}|>\s?|\s*[-*]\s+|\s*\d+\.\s+)/.test(lines[i])
      ) {
        para.push(lines[i]);
        i++;
      }
      nodes.push(<p key={key++}>{renderInline(para.join(' '))}</p>);
    }
    return nodes;
  }

  return <div className="paper">{renderBlocks()}</div>;
}

type DiffRow = { kind: 'ctx' | 'add' | 'del'; text: string };

function computeLineDiff(beforeText: string, afterText: string): DiffRow[] {
  const a = beforeText.replace(/\r\n/g, '\n').split('\n');
  const b = afterText.replace(/\r\n/g, '\n').split('\n');
  if (a.length * b.length > 400_000) {
    return [
      ...a.map(text => ({ kind: 'del' as const, text })),
      ...b.map(text => ({ kind: 'add' as const, text })),
    ];
  }
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rows.push({ kind: 'ctx', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: 'del', text: a[i++] });
    } else {
      rows.push({ kind: 'add', text: b[j++] });
    }
  }
  while (i < m) rows.push({ kind: 'del', text: a[i++] });
  while (j < n) rows.push({ kind: 'add', text: b[j++] });
  return rows;
}

function renderDiff(rows: DiffRow[]) {
  return rows.map((row, index) => (
    <div key={index} className={`diff-line diff-${row.kind}`}>
      {row.kind === 'add' ? '+ ' : row.kind === 'del' ? '- ' : '  '}{row.text}
    </div>
  ));
}

function suggestDerivedId(purpose: string, existingIds: Set<string>): string {
  const base = `team.${purpose}`;
  if (!existingIds.has(base)) return base;
  for (let n = 2; n < 99; n++) {
    const candidate = `${base}-${n}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString().slice(-4)}`;
}

function namingToStrings(naming: Naming | null) {
  const p = naming?.prefixes;
  return {
    feature: (p?.feature ?? ['feat/']).join(', '),
    fix: (p?.fix ?? ['hotfix/']).join(', '),
    maintenance: (p?.maintenance ?? ['chore/']).join(', '),
    documentation: (p?.documentation ?? ['docs/']).join(', '),
  };
}

function parseNamingStrings(form: { feature: string; fix: string; maintenance: string; documentation: string }): Naming {
  const split = (val: string) =>
    val
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  return {
    prefixes: {
      feature: split(form.feature),
      fix: split(form.fix),
      maintenance: split(form.maintenance),
      documentation: split(form.documentation),
    },
  };
}

type Language = 'zh-CN' | 'en' | 'ja';
function StudioApp() {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('studio.language');
    return saved === 'en' || saved === 'ja' ? saved : 'zh-CN';
  });
  const t = (zh: string, en: string, ja: string) => language === 'en' ? en : language === 'ja' ? ja : zh;
  function renderNaming({ namingBefore, namingAfter }: NamingReview) {
    if (namingBefore === undefined && namingAfter === undefined) return null;
    return <p>{t('生效分支前缀', 'Effective branch prefixes', '有効なブランチ接頭辞')} · {[namingBefore, namingAfter].map(naming => naming
      ? Object.entries(naming.prefixes).map(([kind, prefixes]) => kind + ' ' + prefixes.join(', ')).join(' · ')
      : t('未解析','Unresolved','未解決')).join(' → ')}</p>;
  }

  const catalogLabel = (source: string) => {
    const pair = catalogTranslations[source];
    return pair ? t(source, pair[0], pair[1]) : source;
  };
  useEffect(() => {
    document.documentElement.lang = language;
    void window.studio.setLanguage(language);
    localStorage.setItem('studio.language', language);
  }, [language]);
  const [libraryPath, setLibraryPath] = useState('');
  const [workspacePath, setWorkspacePath] = useState<string | null>(null);
  const [defaultOperation, setDefaultOperation] = useState<string | null>(null);
  const [standards, setStandards] = useState<StandardItem[]>([]);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [activeSummary, setActiveSummary] = useState<ActiveSummary | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [query, setQuery] = useState('');

  const [selectedKind, setSelectedKind] = useState<'standard' | 'custom' | 'snapshot'>('standard');
  const [selectedRecord, setSelectedRecord] = useState<PracticeRecord | null>(null);
  const [officialBaseRecord, setOfficialBaseRecord] = useState<PracticeRecord | null>(null);

  const [viewMode, setViewMode] = useState<'read' | 'edit' | 'diff'>('read');
  const [draftView, setDraftView] = useState<'edit' | 'preview' | 'diff'>('edit');
  const [applicability, setApplicability] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [loadedWorkingDigest, setLoadedWorkingDigest] = useState<string>();
  const [editText, setEditText] = useState('');
  const [namingForm, setNamingForm] = useState({
    feature: 'feat/',
    fix: 'hotfix/',
    maintenance: 'chore/',
    documentation: 'docs/',
  });

  const [showDeriveForm, setShowDeriveForm] = useState(false);
  const [deriveId, setDeriveId] = useState('');
  const [deriveTitle, setDeriveTitle] = useState('');

  const [workspaceInput, setWorkspaceInput] = useState('');
  const [libraryInput, setLibraryInput] = useState('');
  const [extraOperations, setExtraOperations] = useState<string[]>([]);
  const [overview, setOverview] = useState(false);
  const [creating, setCreating] = useState(false);
  const catalogOperations = [...new Set(standards.flatMap(std => std.operations))];
  const customPins = activeSummary?.practices?.filter(pin => !standards.some(std => std.purpose === pin.purpose)) ?? [];
  const [operationInput, setOperationInput] = useState('');
  const [adoptPlan, setAdoptPlan] = useState<AdoptPlan | null>(null);
  const [withdrawPlan, setWithdrawPlan] = useState<AdoptPlan | null>(null);

  const [status, setStatus] = useState<{ kind: 'info' | 'warn' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const existingIds = useMemo(() => new Set(libraryItems.map(item => item.id)), [libraryItems]);
  const standardByPurpose = useMemo(() => new Map(standards.map(s => [s.purpose, s])), [standards]);
  const standardById = useMemo(() => new Map(standards.map(s => [s.id, s])), [standards]);
  const currentCatalog: StandardItem | null = useMemo(() => {
    if (!selectedRecord) return null;
    if (selectedKind === 'standard') {
      return standardById.get(selectedRecord.content.id) ?? null;
    }
    if (selectedRecord.content.origin?.kind === 'derived') {
      const parent = standardById.get(selectedRecord.content.origin.parent);
      if (parent) return parent;
    }
    return standardByPurpose.get(selectedRecord.content.purpose) ?? null;
  }, [selectedKind, selectedRecord, standardById, standardByPurpose]);

  const dirty = useMemo(() => {
    if (selectedKind !== 'custom' || viewMode !== 'edit' || !selectedRecord) return false;
    const textChanged = editText !== selectedRecord.content.markdown;
    const titleChanged = editTitle.trim() !== selectedRecord.content.title;
    let namingChanged = false;
    if (selectedRecord.content.purpose === 'git-flow') {
      namingChanged =
        JSON.stringify(parseNamingStrings(namingForm)) !==
        JSON.stringify(selectedRecord.content.naming);
    }
    return Boolean(loadedWorkingDigest) || applicability.trim() !== selectedRecord.content.applicability || textChanged || titleChanged || namingChanged;
  }, [selectedKind, viewMode, selectedRecord, editText, editTitle, applicability, namingForm, loadedWorkingDigest]);

  useLayoutEffect(() => {
    if (!dirty) return;
    function protectDraft(event: BeforeUnloadEvent) {
      event.returnValue = false;
      event.preventDefault();
    }
    window.addEventListener('beforeunload', protectDraft);
    return () => window.removeEventListener('beforeunload', protectDraft);
  }, [dirty]);

  function confirmDiscard(): boolean {
    return !dirty || window.confirm(t('放弃未保存的正文并切换视图？', "Discard unsaved changes?", "未保存の変更を破棄しますか？"));
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      const msg = String(error instanceof Error ? error.message : error);
      setAdoptPlan(null);
      setWithdrawPlan(null);
      setStatus({
        kind: 'error',
        text: msg.includes('requires its creation receipt')
          ? t('撤销最后一项需要原创建回执。请核对 Profile 是否保持受管状态，切回首次采纳时使用的个人库，再预览撤销。', 'Check the managed Profile and switch to the library holding its creation receipt. Then preview withdrawal again.', '管理対象の Profile を確認し、作成時の受領記録があるライブラリに切り替えて再確認してください。')
          : msg.includes('stale draft')
          ? t('保存冲突（stale draft）：磁盘正文或已保存修订已变化。你的修改已完整保留在编辑区，可复制后重新读取整合。', "Save conflict (stale draft). Your edits are still in the editor. Reload to reconcile them with the newer draft.", "保存が競合しました（stale draft）。編集内容は保持されています。再読み込みして新しい下書きと照合してください。")
          : msg,
      });
    } finally {
      setBusy(false);
    }
  }

  function applyRecordSelection(
    kind: 'standard' | 'custom' | 'snapshot',
    record: PracticeRecord,
    catalogMap: Map<string, StandardItem>,
    fallbackOperation: string | null,
    autoEdit = false
  ) {
    setExtraOperations([]);
    setSelectedKind(kind);
    setSelectedRecord(record);
    setLoadedWorkingDigest(undefined);
    setEditTitle(record.content.title);
    setApplicability(record.content.applicability);
    setDraftView('edit');
    setEditText(record.content.markdown);
    setNamingForm(namingToStrings(record.content.naming));
    setViewMode(autoEdit && kind === 'custom' ? 'edit' : 'read');
    setShowDeriveForm(false);
    setAdoptPlan(null);
    setWithdrawPlan(null);
    const std = catalogMap.get(record.content.purpose);
    setOperationInput(fallbackOperation || std?.defaultOperation || 'feature.change');
  }

  async function selectStandard(id: string, catalogList = standards, fallbackOp = defaultOperation) {
    if (!confirmDiscard()) return;
    await run(async () => {
      const record = await window.studio.readStandard(id);
      const map = new Map(catalogList.map(s => [s.purpose, s]));
      applyRecordSelection('standard', record, map, fallbackOp);
      setOfficialBaseRecord(record);
      setStatus(null);
    });
  }

  async function selectCustom(id: string, catalogList = standards, fallbackOp = defaultOperation, autoEdit = false) {
    if (!confirmDiscard()) return;
    await run(async () => {
      const record = await window.studio.readPractice(id);
      const map = new Map(catalogList.map(s => [s.purpose, s]));
      applyRecordSelection('custom', record, map, fallbackOp, autoEdit);
      const std = map.get(record.content.purpose);
      if (std) {
        try {
          setOfficialBaseRecord(await window.studio.readStandard(std.id));
        } catch {
          setOfficialBaseRecord(null);
        }
      } else {
        setOfficialBaseRecord(null);
      }
      setStatus(null);
    });
  }

  async function selectActive(entry: NonNullable<ActiveSummary['practices']>[number]) {
    if (!confirmDiscard()) return;
    await run(async () => {
      const std = standardByPurpose.get(entry.purpose);
      const variant = libraryItems.find(item => item.id === entry.id && item.revision === entry.revision);
      const pinned = await window.studio.readActive(entry);
      let record = pinned;
      let kind: typeof selectedKind = 'snapshot';
      if (variant) {
        const local = await window.studio.readPractice(entry.id).catch(() => null);
        if (local?.revision === pinned.revision) {
          record = local;
          kind = 'custom';
        }
      } else if (std?.id === entry.id && std.revision === pinned.revision) {
        record = await window.studio.readStandard(std.id);
        kind = 'standard';
      }
      applyRecordSelection(kind, record, standardByPurpose, entry.operation);
      setOfficialBaseRecord(std ? await window.studio.readStandard(std.id) : null);
      setStatus(null);
    });
  }

  useEffect(() => {
    void run(async () => {
      const boot = await window.studio.bootstrap();
      setLibraryPath(boot.library);
      setWorkspacePath(boot.workspace);
      setDefaultOperation(boot.defaultOperation);
      setStandards(boot.standards);
      setLibraryItems(boot.libraryItems);
      setActiveSummary(boot.active);
      setReadiness(boot.readiness);
      const map = new Map(boot.standards.map(s => [s.purpose, s]));
      if (boot.initialId && boot.libraryItems.some(item => item.id === boot.initialId)) {
        const record = await window.studio.readPractice(boot.initialId);
        applyRecordSelection('custom', record, map, boot.defaultOperation);
        const std = map.get(record.content.purpose);
        if (std) setOfficialBaseRecord(await window.studio.readStandard(std.id));
      } else if (boot.standards.length > 0) {
        const firstStd = await window.studio.readStandard(boot.standards[0].id);
        applyRecordSelection('standard', firstStd, map, boot.defaultOperation);
        setOfficialBaseRecord(firstStd);
      }
    });
  }, []);

  async function refreshAll() {
    if (!confirmDiscard()) return;
    await run(async () => {
      const [stds, libs, project] = await Promise.all([
        window.studio.listStandards(),
        window.studio.listLibrary(),
        window.studio.workspaceStatus(),
      ]);
      setStandards(stds);
      setLibraryItems(libs);
      setActiveSummary(project.active);
      setReadiness(project.readiness);
      const map = new Map(stds.map(s => [s.purpose, s]));
      if (selectedRecord) {
        if (selectedKind === 'snapshot') {
          const pin = project.active?.practices?.find(p => p.operation === operationInput &&
            p.purpose === selectedRecord.content.purpose);
          if (pin) {
            applyRecordSelection('snapshot', await window.studio.readActive(pin), map, pin.operation);
          } else {
            const baseline = map.get(selectedRecord.content.purpose) ?? stds[0];
            const rec = await window.studio.readStandard(baseline.id);
            applyRecordSelection('standard', rec, map, operationInput);
            setOfficialBaseRecord(rec);
          }
        } else if (selectedKind === 'standard') {
          const rec = await window.studio.readStandard(selectedRecord.content.id);
          applyRecordSelection('standard', rec, map, operationInput || defaultOperation);
          setOfficialBaseRecord(rec);
        } else {
          const rec = await window.studio.readPractice(selectedRecord.content.id);
          applyRecordSelection('custom', rec, map, operationInput || defaultOperation);
        }
      }
      setStatus({ kind: 'info', text: t('已同步最新官方方案与个人库状态', "Standards and library refreshed", "標準と個人ライブラリを再読み込みしました") });
    });
  }

  function openDerivePanel() {
    if (!selectedRecord || selectedKind !== 'standard') return;
    const std = standardById.get(selectedRecord.content.id);
    setDeriveId(suggestDerivedId(selectedRecord.content.purpose, existingIds));
    const label = std ? catalogLabel(std.displayNameZh) : selectedRecord.content.title;
    setDeriveTitle(label + t('（团队定制）', ' (team variant)', '（チーム版）'));
    setShowDeriveForm(true);
    setStatus(null);
  }

  async function handleDeriveSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedRecord || selectedKind !== 'standard') return;
    await run(async () => {
      const created = await window.studio.derive({
        parent: selectedRecord.content.id,
        base: selectedRecord.revision,
        id: deriveId.trim(),
        title: deriveTitle.trim() || undefined,
      });
      const libs = await window.studio.listLibrary();
      setLibraryItems(libs);
      applyRecordSelection('custom', created, standardByPurpose, operationInput || defaultOperation, true);
      setOfficialBaseRecord(selectedRecord);
      setStatus({
        kind: 'info',
        text: t(`已从 ${selectedRecord.content.id} 派生个人定制方案 ${created.content.id}，现在可直接编辑正文（支持中文或英文）并保存。`, `Created ${created.content.id} from ${selectedRecord.content.id}. You can now edit the copy.`, `${selectedRecord.content.id} から ${created.content.id} を作成しました。本文を編集できます。`),
      });
    });
  }

  async function createOriginal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) || '').trim();
    await run(async () => {
      const record = await window.studio.create({ id: field('id'), purpose: field('purpose'), title: field('title'),
        applicability: field('applicability'), markdown: field('markdown') });
      setLibraryItems(await window.studio.listLibrary());
      applyRecordSelection('custom', record, standardByPurpose, 'feature.change', false);
      setOfficialBaseRecord(null);
      setCreating(false);
      setOverview(false);
    });
  }

  async function handleSave() {
    if (!selectedRecord || selectedKind !== 'custom') return;
    await run(async () => {
      const naming =
        selectedRecord.content.purpose === 'git-flow' ? parseNamingStrings(namingForm) : undefined;
      const saved = await window.studio.save({
        id: selectedRecord.content.id,
        base: selectedRecord.revision,
        markdown: editText,
        applicability: applicability.trim(),
        workingDigest: loadedWorkingDigest,
        title: editTitle.trim() || selectedRecord.content.title,
        naming,
      });
      const libs = await window.studio.listLibrary();
      setLibraryItems(libs);
      applyRecordSelection('custom', saved, standardByPurpose, operationInput || defaultOperation, false);
      setStatus({
        kind: 'info',
        text: t(`新修订已保存至个人库（${saved.revision.slice(0, 10)}），对应 Markdown 文件已同步更新。`, `Saved revision ${saved.revision.slice(0, 10)} and updated the Markdown draft.`, `リビジョン ${saved.revision.slice(0, 10)} と Markdown の下書きを保存しました。`),
      });
    });
  }

  async function handleLoadExternalDraft() {
    if (selectedRecord?.workingMarkdown === undefined || !selectedRecord.workingDigest) return;
    setLoadedWorkingDigest(selectedRecord.workingDigest);
    setEditText(selectedRecord.workingMarkdown);
    setDraftView('edit');
    setViewMode('edit');
    setStatus({
      kind: 'warn',
      text: t('已载入磁盘上外部修改的 Markdown 正文；核对后点击「保存修订」即可生成新定版。', "External draft loaded. Review your changes and save a revision.", "外部の下書きを読み込みました。内容を確認して保存してください。"),
    });
  }

  async function handlePickLibrary(raw?: string) {
    if (!confirmDiscard()) return;
    await run(async () => {
      const first = await window.studio.readStandard(standards[0].id);
      const picked = await window.studio.pickLibrary(raw);
      if (!picked) return;
      setLibraryPath(picked.library);
      setLibraryItems(picked.libraryItems);
      applyRecordSelection('standard', first, standardByPurpose, defaultOperation);
      setOfficialBaseRecord(first);
      setStatus({ kind: 'info', text: t(`已切换个人库目录：${picked.library}`, `Switched library to ${picked.library}`, `ライブラリを ${picked.library} に切り替えました`) });
    });
  }

  async function handlePickWorkspace(raw?: string) {
    await run(async () => {
      const picked = await window.studio.pickWorkspace(raw);
      if (!picked) return;
      if (selectedKind === 'snapshot') {
        const std = currentCatalog ?? standards[0];
        const record = await window.studio.readStandard(std.id);
        applyRecordSelection('standard', record, standardByPurpose, defaultOperation);
        setOfficialBaseRecord(record);
      }
      setWorkspacePath(picked.workspace);
      setActiveSummary(picked.active);
      setReadiness(picked.readiness);
      setAdoptPlan(null);
      setWithdrawPlan(null);
      setStatus({ kind: 'info', text: t(`已连接目标项目：${picked.workspace}`, `Connected to ${picked.workspace}`, `対象プロジェクトを ${picked.workspace} に設定しました`) });
    });
  }

  async function handlePreviewAdopt() {
    if (!selectedRecord) return;
    await run(async () => {
      const plan = await window.studio.previewAdopt({
        id: selectedRecord.content.id,
        revision: selectedRecord.revision,
        operation: operationInput.trim(),
        operations: [...new Set([operationInput.trim(), ...extraOperations])],
        isStandard: selectedKind === 'standard',
      });
      setWithdrawPlan(null);
      setAdoptPlan(plan);
      setStatus({ kind: 'info', text: t('请核对下方项目变更预览，确认无误后点击「确认采纳」。', "Review the preview before confirming adoption.", "変更を確認してから採用してください。") });
    });
  }

  async function handleApplyAdopt() {
    await run(async () => {
      let applied;
      try { applied = await window.studio.applyAdopt(adoptPlan!.confirmation); }
      catch (error) {
        setAdoptPlan(null);
        setActiveSummary((await window.studio.workspaceStatus()).active);
        throw error;
      }
      const { receiptPath, active } = applied;
      setAdoptPlan(null);
      setActiveSummary(active);
      setStatus({ kind: 'info', text: t(`已采纳 · 回执 ${receiptPath}`, `Adopted · Receipt ${receiptPath}`, `採用しました · 受領記録 ${receiptPath}`) });
    });
  }

  async function handlePreviewWithdraw(purpose: string, operation: string) {
    await run(async () => {
      const plan = await window.studio.previewWithdraw({ purpose, operation });
      setAdoptPlan(null);
      setWithdrawPlan(plan);
      setStatus({ kind: 'warn', text: t('请核对下方撤销预览，确认后才会从项目移除该实践声明。', "Review the scope before confirming withdrawal.", "解除の対象範囲を確認してください。") });
    });
  }

  async function handleApplyWithdraw() {
    await run(async () => {
      const { active } = await window.studio.applyWithdraw(withdrawPlan!.planDigest);
      setWithdrawPlan(null);
      setActiveSummary(active);
      if (selectedKind === 'snapshot') {
        const baseline = currentCatalog ?? standards[0];
        const rec = await window.studio.readStandard(baseline.id);
        applyRecordSelection('standard', rec, standardByPurpose, operationInput);
        setOfficialBaseRecord(rec);
      }
      setStatus({ kind: 'info', text: t('已从项目撤销该实践选择（个人库修订完整保留）。', "Selection withdrawn. Your library revisions are retained.", "採用を解除しました。個人ライブラリのリビジョンは保存されています。") });
    });
  }

  const normalizedQuery = query.trim().toLowerCase();
  const matches = (...fields: string[]) => fields.some(value => value.toLowerCase().includes(normalizedQuery));
  const belongsTo = (item: LibraryItem) => standardByPurpose.get(item.purpose)?.id;
  const legacyItems = libraryItems.filter(item => !belongsTo(item) && matches(item.title, item.id, item.purpose));

  function variantButton(item: LibraryItem) {
    return (
      <button key={item.id} className="nav-item variant" disabled={busy}
        aria-current={selectedKind === 'custom' && selectedRecord?.content.id === item.id ? 'page' : undefined}
        onClick={() => void selectCustom(item.id)}>
        <span className="nav-item-title">{item.title}</span>
        {item.dirty && <span className="pill pill-dirty">{t("本地改动", "Edited on disk", "外部変更あり")}</span>}
      </button>
    );
  }

  function renderMarkdown(text: string) {
    return <MarkdownView text={text} standards={standards} busy={busy} navigate={id => void selectStandard(id)} />;
  }

  function changeOperation(value: string) {
    setOperationInput(value);
    setAdoptPlan(null);
    setWithdrawPlan(null);
  }

  const bindingLabel = readiness?.binding === 'ready' ? t('已接入', 'Bound', '接続済み')
    : readiness?.binding === 'not-adopted' ? t('未接入', 'Unbound', '未接続')
    : readiness?.binding === 'drift' ? t('存在漂移', 'Drift detected', '差異あり')
    : t('待核查', 'Needs inspection', '要確認');
  const matchedActive = activeSummary?.practices?.find(
    p =>
      selectedRecord &&
      p.purpose === selectedRecord.content.purpose &&
      p.operation === operationInput.trim()
  );

  const diffRows = useMemo(() => {
    if (viewMode !== 'diff' || !selectedRecord || !officialBaseRecord) return [];
    return computeLineDiff(officialBaseRecord.content.markdown, selectedRecord.content.markdown);
  }, [viewMode, selectedRecord, officialBaseRecord]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <i className="brand-mark" aria-hidden="true">
            F
          </i>
          <div>
            <span className="brand-title">ForgeRail Studio</span>
            <span className="brand-sub">{t("官方默认方案 · 个人 Markdown 实践库", "Standards and personal practice library", "公式標準と個人ライブラリ")}</span>
          </div>
        </div>

        <div className="sidebar-search">
          <input
            type="search"
            aria-label={t("筛选方案", "Filter practices", "プラクティスを絞り込む")}
            placeholder={t("搜索官方默认方案或个人定制...", "Search standards or variants…", "公式標準や派生版を検索…")}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>

        <nav className="sidebar-nav" aria-label={t("方案目录", "Practices", "プラクティス一覧")}>
          {(['core', 'pack'] as const).map(category => (
            <div className="nav-section" key={category}>
              <div className="nav-heading">{category === 'core' ? 'Core' : 'Pack'}</div>
              {standards.filter(item => item.category === category).map(item => {
                const allVariants = libraryItems.filter(v => belongsTo(v) === item.id);
                const match = matches(catalogLabel(item.displayNameZh), item.displayNameZh, item.title, item.id, item.summaryZh);
                const variants = match ? allVariants : allVariants.filter(v => matches(v.title, v.id));
                if (!match && !variants.length) return null;
                return (
                  <div key={item.id} role="group" aria-label={catalogLabel(item.displayNameZh)}>
                    <button className="nav-item" disabled={busy}
                      aria-current={selectedKind === 'standard' && selectedRecord?.content.id === item.id ? 'page' : undefined}
                      onClick={() => void selectStandard(item.id)}>
                      <span className="nav-item-title">{catalogLabel(item.displayNameZh)}</span>
                    </button>
                    {variants.map(variantButton)}
                  </div>
                );
              })}
            </div>
          ))}
          {legacyItems.length > 0 && (
            <div className="nav-section"><div className="nav-heading">{t("团队自定义约束", "Custom team practices", "チーム独自の制約")}</div>{legacyItems.map(variantButton)}</div>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-path" title={libraryPath}>
            {t("个人库：", "Library: ", "ライブラリ：")}{libraryPath || t('加载中...', "Loading…", "読み込み中…")}
          </div>
          <button disabled={busy} onClick={() => { if (confirmDiscard()) setCreating(true); }}>{t('新建自定义约束', 'New custom practice', '独自の制約を作成')}</button>
          <div className="sidebar-actions">
            <div className="path-connect"><input aria-label={t('个人约束库路径', 'Library path', 'パス')} placeholder={libraryPath || '/…'} value={libraryInput} onChange={event => setLibraryInput(event.target.value)} />
              <button disabled={busy || !libraryInput.trim()} onClick={() => void handlePickLibrary(libraryInput.trim())}>{t('连接', 'Connect', '接続')}</button>
              {window.studio.nativePicker && <button disabled={busy} onClick={() => void handlePickLibrary()}>
              {t("切换个人库", "Switch library", "ライブラリを切り替え")}</button>}</div>

          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">
            {selectedKind === 'snapshot' ? t('项目固定修订', 'Pinned revision', '固定リビジョン') : selectedKind === 'standard' ? t('官方默认方案', "Official standards", "公式標準") : t('我的定制方案', "My variants", "自分の派生版")}　/　
            <strong>
              {selectedKind === 'standard' && currentCatalog
                ? catalogLabel(currentCatalog.displayNameZh)
                : selectedRecord?.content.title ?? t('加载中...', "Loading…", "読み込み中…")}
            </strong>
          </div>
          <div className="topbar-right">
            {workspacePath && <button aria-expanded={overview} onClick={() => setOverview(!overview)}>{t('项目约束全景', 'Project overview', 'プロジェクト概要')}</button>}
            <label className="language-picker" title={t('界面语言', 'Interface language', '表示言語')}>
              <span aria-hidden="true">🌐</span>
              <select aria-label={t('界面语言', 'Interface language', '表示言語')} value={language}
                onChange={event => setLanguage(event.target.value as Language)}>
                <option value="zh-CN">简体中文</option><option value="en">English</option><option value="ja">日本語</option>
              </select>
            </label>
            {dirty && <span className="pill pill-dirty">{t("有未保存修改", "Unsaved edits", "未保存の変更")}</span>}
            <button disabled={busy} onClick={() => void refreshAll()}>
              {t("重新读取", "Reload", "再読み込み")}</button>
          </div>
        </header>

        <div className="scroll">
          <div className="content-wrap">
            {creating && <form className="panel custom-form" onSubmit={event => void createOriginal(event)}>
              <h2>{t('新建自定义约束','New custom practice','独自の制約を作成')}</h2>
              <label>ID<input required name="id" pattern="[a-z][a-z0-9.\-]{0,63}" placeholder="team.frontend" /></label>
              <label>Purpose<input required name="purpose" pattern="[a-z][a-z0-9.\-]{0,63}" placeholder="design-system" /></label>
              <label>{t('标题','Title','タイトル')}<input required name="title" /></label>
              <label>{t('适用范围','Applicability','適用範囲')}<input required name="applicability" /></label>
              <label>Markdown<textarea required name="markdown" /></label>
              <button disabled={busy}>{t('创建修订','Create revision','リビジョンを作成')}</button>
              <button type="button" disabled={busy} onClick={() => setCreating(false)}>{t('取消','Cancel','キャンセル')}</button>
            </form>}
            {overview && workspacePath && <section className="panel overview"><h2>{t('项目约束全景', 'Project overview', 'プロジェクト概要')}</h2>
              <p className="readiness-strip" title={workspacePath}>{workspacePath.split(/[\\/]/).pop() || workspacePath} · {bindingLabel} {readiness?.version} · CLI PATH {readiness?.cliOnPath ? '✓' : '×'}</p>
              <h3>{t('内置官方工程基线','Official baselines','公式標準')}</h3>
              <div className="overview-grid">{standards.map(std => <article key={std.id}><strong>{catalogLabel(std.displayNameZh)}</strong>
                <p>{catalogLabel(std.summaryZh)}</p>
                {(activeSummary?.baselineOperations?.[std.purpose] ?? std.operations).map(op => {
                  const pin = activeSummary?.practices?.find(p => p.purpose === std.purpose && p.operation === op);
                  const unresolved = activeSummary?.unresolvedSelections?.some(item =>
                    item.purpose === std.purpose && (!item.operation || item.operation === op));
                  const verified = activeSummary?.valid && !unresolved;
                  const prefixes = std.withNaming ? activeSummary?.branchPrefixes?.[op] ?? pin?.prefixes : undefined;
                  return <div className="operation-row" key={op}><button disabled={busy} onClick={() => { setOverview(false); void (pin ? selectActive(pin) : selectStandard(std.id, standards, op)); }}>{op} · <span className={pin ? "state-pill pinned" : verified ? "state-pill" : "state-pill pending"}>{pin ? pin.title + ' · ' + pin.revision.slice(0,12) : verified ? t('官方默认','Official baseline','公式標準') : t('待核验','Unverified','未確認')}</span></button>
                    {prefixes && <small>{Object.entries(prefixes).map(([kind, values]) => kind + ' ' + values.join(', ')).join(' · ')}</small>}
                    {pin?.ruleSummary && <small>{pin.ruleSummary}</small>}
                    {pin && <button disabled={busy} onClick={() => {setOverview(false); void handlePreviewWithdraw(pin.purpose, op);}}>{t('恢复默认','Restore default','標準に戻す')}</button>}</div>;
                })}</article>)}</div>
              {customPins.length > 0 && <section><h3>{t('团队自定义扩展约束','Custom practices','チーム独自の制約')}</h3>
                {customPins.map(pin => <div className="operation-row" key={pin.purpose + ':' + pin.operation}>
                  <button disabled={busy} onClick={() => {setOverview(false); void selectActive(pin);}}>{pin.purpose} · {pin.operation} · <span className="state-pill pinned">{pin.title} · {pin.revision.slice(0,12)}</span></button>
                  <button disabled={busy} onClick={() => {setOverview(false); void handlePreviewWithdraw(pin.purpose, pin.operation);}}>{t('撤销','Withdraw','解除')}</button></div>)}</section>}
            </section>}
            {status && (
              <output
                role="status"
                className={`banner ${
                  status.kind === 'error'
                    ? 'banner-error'
                    : status.kind === 'warn'
                      ? 'banner-warn'
                      : 'banner-info'
                }`}
              >
                <span>{status.text}</span>
              </output>
            )}

            {selectedRecord && (
              <>
                <div className="hero">
                  <h1>
                    {selectedKind === 'standard' && currentCatalog
                      ? catalogLabel(currentCatalog.displayNameZh)
                      : selectedRecord.content.title}
                  </h1>
                  <div className="meta-row">
                    <span>
                      ID: <code>{selectedRecord.content.id}</code>
                    </span>
                    <span>
                      {t("场景:", "Purpose: ", "用途：")}<code>{selectedRecord.content.purpose}</code>
                    </span>
                    <span>
                      {t("修订:", "Revision: ", "リビジョン：")}<code title={selectedRecord.revision}>{selectedRecord.revision.slice(0, 12)}</code>
                    </span>
                    {currentCatalog && (
                      <span>
                        {t("替代内置:", "Replaces: ", "置き換え対象：")}<code>{currentCatalog.reference}</code>
                      </span>
                    )}
                    {selectedRecord.content.origin?.kind === 'derived' && (
                      <span>
                        {t("派生自:", "Derived from: ", "派生元：")}<code>{selectedRecord.content.origin.parent}</code>
                      </span>
                    )}
                  </div>
                </div>

                {currentCatalog && (
                  <div className="cards-grid">
                    <div className="card card-full">
                      <h3>{t("适用场景与职责", "Scope and responsibilities", "適用範囲と責務")}</h3>
                      <p>{catalogLabel(currentCatalog.summaryZh)}</p>
                    </div>
                    <div className="card">
                      <h3>{t("可由团队自由定制的做法", "Customizable practices", "カスタマイズできる項目")}</h3>
                      <ul>
                        {currentCatalog.customizableZh.map((item, idx) => (
                          <li key={idx}>{catalogLabel(item)}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="card card-warn">
                      <h3>{t("不可被实践正文覆盖的内核红线", "Fixed safeguards", "変更できない制約")}</h3>
                      <ul>
                        {currentCatalog.guardrailsZh.map((item, idx) => (
                          <li key={idx}>{catalogLabel(item)}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {selectedKind === 'custom' && selectedRecord.draftDirty && viewMode !== 'edit' && (
                  <div className="banner banner-warn">
                    <span>
                      {t("检测到个人库磁盘文件", "Draft file ", "下書きファイル")}<code>drafts/{selectedRecord.content.id}.md</code> {t("已被外部编辑器修改，尚未定版。", " has external changes.", " に外部変更があります。")}</span>
                    <button disabled={busy} onClick={() => void handleLoadExternalDraft()}>
                      {t("载入外部修改并定版", "Load external edits", "外部の変更を読み込む")}</button>
                  </div>
                )}

                {showDeriveForm && selectedKind === 'standard' && (
                  <form className="panel" onSubmit={e => void handleDeriveSubmit(e)}>
                    <h2>{t("基于官方默认方案创建个人定制副本", "Create a variant from this standard", "公式標準から派生版を作成")}</h2>
                    <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--ink-muted)' }}>
                      {t("官方原版保持只读作为单一权威基线；派生后将在你的个人 Markdown 实践库中生成可自由编辑（支持中文或英文）的副本。", "The standard stays read-only. Edit the copy in your personal library.", "公式標準は読み取り専用です。個人ライブラリに作成したコピーを編集できます。")}</p>
                    <div className="form-grid">
                      <div className="field">
                        <label htmlFor="derive-id">{t("自定义方案 ID", "Variant ID", "派生版 ID")}</label>
                        <input
                          id="derive-id"
                          required
                          value={deriveId}
                          onChange={e => setDeriveId(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="derive-title">{t("中文/显示标题", "Display title", "表示名")}</label>
                        <input
                          id="derive-title"
                          required
                          value={deriveTitle}
                          onChange={e => setDeriveTitle(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="toolbar-group">
                      <button className="primary" type="submit" disabled={busy}>
                        {t("创建副本并开始编辑", "Create and edit", "作成して編集")}</button>
                      <button type="button" onClick={() => setShowDeriveForm(false)}>
                        {t("取消", "Cancel", "キャンセル")}</button>
                    </div>
                  </form>
                )}

                <div className="toolbar">
                  <div className="toolbar-group">
                    <h2 style={{ margin: 0, fontSize: 16 }}>
                      {selectedKind === 'standard'
                        ? t('官方权威正文（只读原版）', "Official text (read only)", "公式本文（読み取り専用）")
                        : viewMode === 'edit'
                          ? t('编辑定制正文', "Edit variant", "派生版を編集")
                          : viewMode === 'diff'
                            ? t('与官方原版差异对比', "Changes from standard", "公式標準との差分")
                            : t('定制方案正文', "Variant text", "派生版の本文")}
                    </h2>
                  </div>

                  <div className="toolbar-group">
                    {selectedKind === 'standard' ? (
                      <button className="primary" disabled={busy} onClick={openDerivePanel}>
                        {t("基于官方方案定制并编辑", "Customize this standard", "この標準をカスタマイズ")}</button>
                    ) : selectedKind === 'snapshot' ? (
                      <span>{t('项目固定修订（只读）', 'Pinned project revision (read only)', 'プロジェクトの固定版（読み取り専用）')}</span>
                    ) : viewMode === 'edit' ? (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (!confirmDiscard()) return;
                            setEditTitle(selectedRecord.content.title);
                            setApplicability(selectedRecord.content.applicability);
                            setLoadedWorkingDigest(undefined);
                            setEditText(selectedRecord.content.markdown);
                            setNamingForm(namingToStrings(selectedRecord.content.naming));
                            setViewMode('read');
                            setStatus(null);
                          }}
                        >
                          {t("取消", "Cancel", "キャンセル")}</button>
                        <button className="primary" disabled={busy || !dirty || !applicability.trim()} onClick={() => void handleSave()}>
                          {t("保存修订", "Save revision", "リビジョンを保存")}</button>
                      </>
                    ) : (
                      <>
                        <button
                          className={viewMode === 'read' ? 'tab-active' : undefined}
                          disabled={busy}
                          onClick={() => setViewMode('read')}
                        >
                          {t("阅读正文", "Read", "本文を読む")}</button>
                        {officialBaseRecord && (
                          <button
                            className={viewMode === 'diff' ? 'tab-active' : undefined}
                            disabled={busy}
                            onClick={() => setViewMode('diff')}
                          >
                            {t("与官方原版对比", "Compare to standard", "公式標準と比較")}</button>
                        )}
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => {
                            setDraftView('edit');
                            setViewMode('edit');
                            setAdoptPlan(null);
                            setWithdrawPlan(null);
                            setStatus(null);
                          }}
                        >
                          {t("编辑正文", "Edit text", "本文を編集")}</button>
                      </>
                    )}
                  </div>
                </div>

                {viewMode === 'edit' && selectedKind === 'custom' ? (
                  <div className="panel" style={{ marginTop: 8 }}>
                    <div className="field" style={{ marginBottom: 12 }}>
                      <label htmlFor="edit-title">{t("方案显示标题", "Display title", "表示名")}</label>
                      <input
                        id="edit-title"
                        value={editTitle}
                        disabled={busy}
                        onChange={e => setEditTitle(e.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="edit-applicability">{t('适用条件', 'Applicability', '適用条件')}</label>
                      <input id="edit-applicability" required value={applicability} disabled={busy}
                        onChange={e => setApplicability(e.target.value)} />
                    </div>

                    {selectedRecord.content.purpose === 'git-flow' && (
                      <div className="panel" style={{ background: 'var(--surface-alt)', margin: '0 0 12px' }}>
                        <h2 style={{ fontSize: 13 }}>{t("Git 分支前缀结构化配置（同步作用于 branch-check）", "Git branch prefixes used by branch-check", "branch-check が使用するブランチ接頭辞")}</h2>
                        <div className="form-grid" style={{ marginBottom: 0 }}>
                          {(['feature', 'fix', 'maintenance', 'documentation'] as const).map(key => (
                            <div className="field" key={key}>
                              <label htmlFor={`naming-${key}`}>{key} {t("前缀（逗号分隔）", " prefixes (comma-separated)", " の接頭辞（カンマ区切り）")}</label>
                              <input
                                id={`naming-${key}`}
                                value={namingForm[key]}
                                disabled={busy}
                                onChange={e => setNamingForm({ ...namingForm, [key]: e.target.value })}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="toolbar-group">
                      {(['edit', 'preview', 'diff'] as const).map((tab, index) =>
                        <button key={tab} aria-pressed={draftView === tab} onClick={() => setDraftView(tab)}>
                          {[t('编辑', 'Edit', '編集'), t('实时预览', 'Live preview', 'プレビュー'),
                            t('与已保存正文比较', 'Compare with saved text', '保存済み本文との差分')][index]}
                        </button>)}
                    </div>
                    {draftView === 'preview' ? renderMarkdown(editText) : draftView === 'diff' ? (
                      <div className="diff-box">{renderDiff(computeLineDiff(selectedRecord.content.markdown, editText))}</div>
                    ) : (
                    <div className="field">
                      <label htmlFor="guide-editor">{t("实践正文（支持中文或英文 Markdown，Cmd/Ctrl+S 快速保存）", "Practice text (Markdown, Cmd/Ctrl+S to save)", "本文（Markdown、Cmd/Ctrl+S で保存）")}</label>
                      <textarea
                        id="guide-editor"
                        aria-label={t("实践正文", "Practice text", "プラクティス本文")}
                        className="guide-editor"
                        autoFocus
                        value={editText}
                        disabled={busy}
                        onChange={e => {
                          setEditText(e.target.value);
                          setStatus(null);
                        }}
                        onKeyDown={e => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                            e.preventDefault();
                            if (dirty && !busy && applicability.trim()) void handleSave();
                          }
                        }}
                      />
                    </div>)}
                  </div>
                ) : viewMode === 'diff' && officialBaseRecord ? (
                  <div className="diff-box">
                    {diffRows.every(r => r.kind === 'ctx') ? (
                      <div className="diff-line diff-ctx">{t("当前定制正文与官方原版完全一致。", "The variant matches the official text.", "本文は公式標準と一致します。")}</div>
                    ) : (
                      renderDiff(diffRows)
                    )}
                  </div>
                ) : (
                  renderMarkdown(selectedRecord.content.markdown)
                )}

                {/* Independent Project Adoption & Withdrawal Panel */}
                <section className="panel" aria-label={t("项目采纳与撤销", "Project adoption and withdrawal", "プロジェクトでの採用と解除")}>
                  <div className="adoption-header">
                    <div>
                      <h2 style={{ margin: 0 }}>{t("项目采纳与生效状态（独立于正文编辑）", "Project adoption", "プロジェクトへの採用")}</h2>
                      <div className="meta-row" style={{ marginTop: 4 }}>
                        <span>
                          {t("目标项目：", "Project: ", "プロジェクト：")}<code>{workspacePath ?? t('尚未选择（可仅在个人库浏览和编辑方案）', "No project selected", "プロジェクト未選択")}</code>
                        </span>
                      </div>
                    </div>
                    <div className="path-connect"><input aria-label={t('项目工作区路径', 'Workspace path', 'パス')} placeholder={workspacePath || '/…'} value={workspaceInput} onChange={event => setWorkspaceInput(event.target.value)} />
              <button disabled={busy || !workspaceInput.trim()} onClick={() => void handlePickWorkspace(workspaceInput.trim())}>{t('连接', 'Connect', '接続')}</button>
              {window.studio.nativePicker && <button disabled={busy} onClick={() => void handlePickWorkspace()}>
                      {workspacePath ? t('切换项目目录', "Switch project", "プロジェクトを切り替え") : t('选择项目目录', "Choose project", "プロジェクトを選択")}
                    </button>}</div>
                  </div>

                  {workspacePath && readiness && <div className="project-readiness">
                    <p>{t('宿主 Skill 绑定', 'Host Skill binding', 'ホスト Skill 接続')} · {bindingLabel} {readiness.version}
                      {' | CLI (PATH) · '}{readiness.cliOnPath ? t('可达', 'Available', '利用可能') : t('不可达', 'Unavailable', '利用不可')}</p>
                    {(!readiness.supportsPracticeSelection || !readiness.cliOnPath) && <div className="banner banner-warn">
                      <span>{readiness.binding === 'ready' && !readiness.supportsPracticeSelection
                        ? t('当前项目绑定的版本尚不支持自动读取已采纳实践。可先配置 Profile，并预览升级至 0.2.0 或更高版本。',
                          'The installed binding predates Practice support. Configure the Profile now and preview an update to 0.2.0 or later.',
                          '接続済みのバージョンは採用済みプラクティスの自動読み込みに未対応です。Profile を設定し、0.2.0 以降への更新をプレビューしてください。')
                        : t('宿主 Skill 绑定或 CLI PATH 尚未就绪。可以先配置 Profile，Agent 暂不会自动读取已采纳实践。',
                        'Host Skill binding or CLI PATH needs attention. You can configure the Profile now. Agents cannot automatically read adopted practices yet.',
                        'ホスト Skill 接続または CLI の PATH を確認してください。Profile は先に設定できますが、Agent は採用済みの内容をまだ自動で読み取れません。')}</span>
                      <button disabled={busy} onClick={() => void run(async () => {
                        await window.studio.copySetupGuidance();
                        setStatus({ kind: 'info', text: t('已复制接入提示词', 'Setup prompt copied', '接続手順をコピーしました') });
                      })}>{t('复制接入提示词', 'Copy setup prompt', '接続手順をコピー')}</button>
                    </div>}
                  </div>}

                  {workspacePath && activeSummary && (
                    <>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {t("当前项目已生效实践（", "Active practices (", "採用中のプラクティス（")}{activeSummary.practices?.length ?? 0} {t("项 · 状态", " · status ", " 件 · 状態")}{' '}
                        <code>{activeSummary.status}</code>）：
                      </div>
                      <div className="adoption-list">
                        {(activeSummary.unresolvedSelections ?? []).map((item, index) => (
                          <span className="banner banner-warn" key={index}>{t("无法核验已采纳实践：", "Unverified selection: ", "採用を検証できません：")}{item.purpose} · {item.operation} · {item.reason}</span>
                        ))}
                        {activeSummary.status === 'unresolved' && !activeSummary.unresolvedSelections?.length && (
                          <span className="banner banner-warn">{t("无法核验当前项目：", "Unverified project: ", "プロジェクトを検証できません：")}{activeSummary.reason || activeSummary.message || t('缺少有效证据', "insufficient evidence", "確認に必要な情報が不足しています")}</span>
                        )}
                        {activeSummary.valid && activeSummary.status === 'unselected' ? (
                          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            {t("当前项目未采纳任何自定义实践，沿用 ForgeRail 官方内置默认。", "This project uses the official defaults.", "このプロジェクトは公式の既定値を使用しています。")}</span>
                        ) : (
                          (activeSummary.practices ?? []).map(p => (
                            <button className="active-chip" disabled={busy} onClick={() => void selectActive(p)} key={`${p.purpose}:${p.operation}`}>
                              <strong>{p.id}</strong> ({p.purpose} · {p.operation}) ·{' '}
                              <code>{p.revision.slice(0, 8)}</code>
                            </button>
                          ))
                        )}
                      </div>

                      <div className="form-grid" style={{ alignItems: 'end' }}>
                        <div className="field">
                          <fieldset disabled={busy || viewMode === 'edit'}><legend>{t('批量采纳','Batch adopt','一括採用')}</legend>
                          {(currentCatalog?.operations ?? catalogOperations).map(op => <label key={op}><input type="checkbox" checked={operationInput === op || extraOperations.includes(op)} disabled={operationInput === op}
                            onChange={event => {setAdoptPlan(null); setExtraOperations(event.target.checked ? [...extraOperations, op] : extraOperations.filter(value => value !== op));}} />{op}</label>)}</fieldset>
                          <label htmlFor="operation-input">{t("适用操作（operation）", "Operation", "対象操作")}</label>
                          {currentCatalog && <select aria-label={t('推荐操作', 'Recommended operations', '推奨操作')}
                            disabled={busy || viewMode === 'edit'} value={currentCatalog.operations.includes(operationInput) ? operationInput : ''}
                            onChange={e => changeOperation(e.target.value)}>
                            <option value="">{t('自定义操作', 'Custom operation', 'カスタム操作')}</option>
                            {currentCatalog.operations.map(op => <option key={op} value={op}>{operationLabels[op] ? t(...operationLabels[op]) + ' · ' : ''}{op}</option>)}
                          </select>}
                          <input
                            id="operation-input"
                            value={operationInput}
                            disabled={busy || viewMode === 'edit'}
                            onChange={e => changeOperation(e.target.value)}
                          />
                        </div>
                        <div className="toolbar-group">
                          <button
                            className="primary"
                            disabled={busy || selectedKind === 'snapshot' || viewMode === 'edit' || !operationInput.trim()}
                            onClick={() => void handlePreviewAdopt()}
                          >
                            {t("预览采纳", "Preview adoption", "採用内容を確認")}</button>
                          {matchedActive && (
                            <button
                              className="danger"
                              disabled={busy || viewMode === 'edit'}
                              onClick={() =>
                                void handlePreviewWithdraw(matchedActive.purpose, matchedActive.operation)
                              }
                            >
                              {t("预览撤销", "Preview withdrawal", "解除内容を確認")}</button>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  {adoptPlan && (
                    <div className="panel" style={{ background: 'var(--surface-alt)', marginBottom: 0 }}>
                      <h2>{t("核对项目采纳变更", "Review adoption", "採用内容の確認")}</h2>
                      {adoptPlan.changes.map(change => <details key={change.operation}><summary>{change.operation} · {change.previous?.slice(0,12) || (currentCatalog ? t('官方默认','Official baseline','公式標準') : t('未采纳','Not adopted','未採用'))} → {change.selected.slice(0,12)}</summary>
                        {renderDiff(computeLineDiff(change.before, change.after))}
                        {renderNaming(change)}
                        {Boolean(change.higherPriorityNaming) && <pre>{JSON.stringify(change.higherPriorityNaming)}</pre>}
                      </details>)}
                      <dl className="review-dl">
                        <dt>{t("目标工作区", "Workspace", "ワークスペース")}</dt>
                        <dd>{adoptPlan.workspace}</dd>
                        <dt>{t("场景与操作", "Purpose and operation", "用途と操作")}</dt>
                        <dd>
                          {adoptPlan.purpose} · {adoptPlan.changes.map(change => change.operation).join(', ')}
                        </dd>
                        {adoptPlan.replacesReference && (
                          <>
                            <dt>{t("单源替代", "Replaced reference", "置き換える参照")}</dt>
                            <dd>
                              <code>{adoptPlan.replacesReference}</code>
                            </dd>
                          </>
                        )}
                      </dl>
                      {adoptPlan.changes.some(change => change.higherPriorityNaming) && (
                        <p className="banner banner-warn" style={{ margin: '8px 0' }}>
                          {t("部分操作受更高优先级的项目命名规则约束。请逐项核对生效前缀。", "Check each operation for prefixes set by higher-priority project rules.", "ブランチ接頭辞には優先度の高いプロジェクト規則が適用されます。本文は引き続き有効です。")}</p>
                      )}
                      <details style={{ marginBottom: 12 }}>
                        <summary style={{ cursor: 'pointer', fontSize: 12 }}>{t("展开完整变更计划 JSON", "Show full plan (JSON)", "変更計画の全体を表示（JSON）")}</summary>
                        <pre>{JSON.stringify(adoptPlan, null, 2)}</pre>
                      </details>
                      <div className="toolbar-group">
                        <button className="primary" disabled={busy} onClick={() => void handleApplyAdopt()}>
                          {t("确认采纳", "Confirm adoption", "採用を確定")}</button>
                        <button disabled={busy} onClick={() => setAdoptPlan(null)}>
                          {t("取消", "Cancel", "キャンセル")}</button>
                      </div>
                    </div>
                  )}

                  {withdrawPlan && (
                    <div className="panel" style={{ background: 'var(--danger-bg)', marginBottom: 0 }}>
                      <h2>{t("核对撤销变更", "Review withdrawal", "解除内容の確認")}</h2>
                      <dl className="review-dl">
                        <dt>{t("目标工作区", "Workspace", "ワークスペース")}</dt>
                        <dd>{withdrawPlan.workspace}</dd>
                        <dt>{t("撤销范围", "Withdrawal scope", "解除範囲")}</dt>
                        <dd>
                          {withdrawPlan.purpose} · {withdrawPlan.operation}
                        </dd>
                        <dt>{t("当前修订", "Current revision", "現在のリビジョン")}</dt>
                        <dd>{withdrawPlan.previous?.slice(0, 12)} {withdrawPlan.replacesReference
                          ? t("→ 恢复默认", "→ default", "→ 既定値")
                          : t("→ 未采纳", "→ Not adopted", "→ 未採用")}</dd>
                      </dl>
                      {renderNaming(withdrawPlan)}
                      <details style={{ marginBottom: 12 }}>
                        <summary style={{ cursor: 'pointer', fontSize: 12 }}>{t("展开完整撤销计划 JSON", "Show withdrawal plan (JSON)", "解除計画の全体を表示（JSON）")}</summary>
                        <pre>{JSON.stringify(withdrawPlan, null, 2)}</pre>
                      </details>
                      <div className="toolbar-group">
                        <button className="danger" disabled={busy} onClick={() => void handleApplyWithdraw()}>
                          {t("确认撤销", "Confirm withdrawal", "解除を確定")}</button>
                        <button disabled={busy} onClick={() => setWithdrawPlan(null)}>
                          {t("取消", "Cancel", "キャンセル")}</button>
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StudioApp />);
