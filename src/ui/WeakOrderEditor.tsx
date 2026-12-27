import { useState } from 'react';
import { weakPlan, confirmOrder } from '../activity/weakPlan';
import { weakGraph } from '../activity/weakSequence';

type Props = {
  read: () => {source:string; context:Record<string,unknown>};
  apply: (context:Record<string,unknown>) => void;
};

export function WeakOrderEditor({read,apply}:Props) {
  const [plan,setPlan] = useState<ReturnType<typeof weakPlan>>();
  const [values,setValues] = useState<string[]>([]);
  const [notice,setNotice] = useState('');
  function prepare() {
    try {
      const {source,context} = read();
      const next = weakPlan(source,context);
      const stored = context.weakSequence as ReturnType<typeof confirmOrder> | undefined;
      setValues(next.sites.map((s,i) =>
        (stored?.source === source &&
          JSON.stringify(stored.sites?.[i]?.callPath)===JSON.stringify(s.callPath) &&
          stored.sites?.[i]?.siteId===s.siteId && stored.sites?.[i]?.usageId===s.usageId &&
          stored.sites?.[i]?.processId===s.processId && stored.sites?.[i]?.libraryId===s.libraryId ? stored.sites?.[i]?.participants ?? s.participants : s.participants).join(', ')));
      setPlan(next);
      setNotice('');
    } catch(e) { setPlan(undefined); setNotice((e as Error).message); }
  }
  function save() {
    try {
      const {source,context} = read();
      if (!plan || JSON.stringify(weakPlan(source,context)) !== JSON.stringify(plan))
        throw Error('Source changed. Read the occurrences again.');
      const weakSequence = confirmOrder(plan,values);
      weakGraph(source,weakSequence,context);
      apply({...context,weakSequence});
      setPlan(undefined);
      setNotice('已套用至輸入資料。請執行生成。');
    } catch(e) { setNotice((e as Error).message); }
  }
  return <div data-weak-order="">
    <button type="button" onClick={prepare}>設定 seq 弱序</button>
    {plan && <fieldset style={{maxHeight:260,overflow:'auto'}}>
      <legend>整個動作的相依關係</legend>
      <p>請輸入每次使用的參與者 ID，以逗號分隔。同一 ID 的動作依 seq 排序。請確認這符合模型。</p>
      {plan.sites.map((s,i)=><label key={i}>{i+1} · {s.callPath?.map(key=>{const [name,offset]=JSON.parse(key);return name+'@'+offset+' / ';})}{s.token} {s.siteId}
        <input data-weak-site={i} value={values[i]} onChange={e=>{
          setValues(values.map((v,k)=>i===k?e.target.value:v)); setNotice('');
        }}/>
      </label>)}
      <p data-weak-pairs="">{plan.candidates.filter(([a,b])=>values[a].split(',').some(v=>
        v.trim() && values[b].split(',').map(x=>x.trim()).includes(v.trim())))
        .map(([a,b])=>(a+1)+' → '+(b+1)).join('、') || '無跨運算元相依'}</p>
      <button type="button" onClick={save}>確認動作相依</button>
      <button type="button" onClick={()=>setPlan(undefined)}>取消</button>
    </fieldset>}
    <span aria-live="polite">{notice}</span>
  </div>;
}
