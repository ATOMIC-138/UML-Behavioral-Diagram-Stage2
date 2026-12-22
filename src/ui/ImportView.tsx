import { useRef, useState } from 'react';
import type { NamedView, ProjectV2, Session } from '../shared/namedViews/types';
import { importOptions, mergeView, needsProject, withLocatedRevision, type ImportChoice } from '../shared/namedViews/portable';
import { unpack, validateProject } from '../shared/namedViews/project';
import { FileButton } from './FileButton';
import { Modal } from './NamedViews';

type Located = { project: ProjectV2; filename: string };
interface Props {
  session: Session;
  view: NamedView;
  cancel: () => void;
  saveProject: () => void;
  commit: (next: Session, view: NamedView, located?: Located) => void;
}

export function ImportView({ session, view, cancel, saveProject, commit }: Props) {
  const [found, setFound] = useState<{ base: Session; located?: Located }>();
  const [error, setError] = useState('');
  const [name, setName] = useState(view.name + ' (2)');
  const ticket = useRef(0);
  const base = found?.base ?? session;
  const options = needsProject(base, view) ? null : importOptions(base, view);
  const conflict = options?.mode === 'conflict';

  async function locate(file: File) {
    const request = ++ticket.current;
    try {
      const text = await file.text();
      if (request !== ticket.current) return;
      const project: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
      validateProject(project);
      const base = withLocatedRevision(session, unpack(project).session, view);
      setFound({ base, located: session.projectId === project.projectId ? undefined : { project, filename: file.name } });
      setError('');
    } catch (err) {
      if (request === ticket.current) setError(err instanceof SyntaxError ? '專案 JSON 損壞，請重新選檔。' : String(err));
    }
  }

  function accept(choice: ImportChoice) {
    try {
      const result = mergeView(base, view, choice, name);
      commit(result.session, result.target, found?.located);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }

  return <Modal close={cancel}>
    <div className="nv-import">
      <h2 id="nv-title">{options ? '匯入視圖' : '請尋找相符的專案'}</h2>
      <strong>{view.name}</strong> · {Math.round(view.camera.scale * 100)}%
      <dl>
        <dt>專案 ID</dt><dd>{view.projectId}</dd>
        <dt>圖形 ID · {view.kind}</dt><dd>{view.diagramId}</dd>
        <dt>版本 ID</dt><dd>{view.revisionId}</dd>
      </dl>
      {!options ? <p>目前缺少{view.projectId === session.projectId ? '指定版本' : '對應專案'}。請選擇含上述版本的專案 JSON，或取消並保留目前畫面。</p>
        : <>
          {found?.located ? <p>開啟「{found.located.filename}」將取代目前專案與未儲存的修改。
            <button type="button" onClick={saveProject}>先儲存目前專案</button></p>
            : <p>{found && '只會補入指定版本。'}切換到不同版本時，目前圖形和修改將保留在暫存工作中。</p>}
          {options.mode === 'open' && <p>清單已有相同視圖，可直接開啟。</p>}
          {conflict && <>
            <p>名稱或 ID 已存在。可另存新視圖{options.existing ? '，或取代「' + options.existing.name + '」' : ''}。</p>
            <label>新視圖名稱<input value={name} onChange={e => setName(e.target.value)} /></label>
          </>}
        </>}
      {error && <p className="nv-error" role="alert">{error}</p>}
      <div className="nv-buttons">
        <button type="button" onClick={cancel}>取消</button>
        {!options ? <FileButton className="nv-primary" label="尋找專案…" onFile={locate} />
          : options.mode === 'conflict' ? <>
            {options.existing && <button type="button" onClick={() => accept('replace')}>取代並開啟</button>}
            <button type="button" className="nv-primary" onClick={() => accept('copy')}>另存並開啟</button>
          </> : <button type="button" className="nv-primary" onClick={() => accept(options.mode)}>
            {found?.located ? '開啟專案與視圖' : options.mode === 'open' ? '開啟視圖' : '匯入並開啟'}
          </button>}
      </div>
    </div>
  </Modal>;
}
