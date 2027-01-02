import {
  currentRheaWitness,
  type RheaWitnessRead,
  type RheaWitnessReference,
} from "@/lib/season1/rhea-witness-view";

type Props = Readonly<{
  reference: RheaWitnessReference | null;
  generation: number;
  read: RheaWitnessRead | null;
}>;

/** Unmounted review component. No client storage, routes, access grants or actions. */
export function Season1RheaWitnessResult({
  reference,
  generation,
  read,
}: Props) {
  const result = currentRheaWitness(reference, generation, read);
  if (!result) return <p role="status">当前无可展示的独立核对结果。</p>;
  return (
    <section key={generation} aria-label="Rhea 同单独立核对">
      <h3>Rhea 政治资本分配</h3>
      <p>仅显示本笔已提交事件的变化。当前余额、开赛决定与业务签收另行核对。</p>
      <table>
        <caption>本笔变动（单位为 political_capital）</caption>
        <thead>
          <tr>
            <th scope="col">项目</th>
            <th scope="col">变更前</th>
            <th scope="col">本次变动</th>
            <th scope="col">变更后</th>
          </tr>
        </thead>
        <tbody>
          {result.metrics.map((m) => (
            <tr key={m.key}>
              <th scope="row">{m.caption}</th>
              <td>{m.before}</td>
              <td>{m.delta}</td>
              <td>{m.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        本笔金融过账 {result.financialPostingCount} 笔，库存过账{" "}
        {result.inventoryPostingCount} 笔。
      </p>
      <details>
        <summary>核对本笔来源</summary>
        <dl>
          <dt>核对依据</dt>
          <dd>{result.decisionRef}</dd>
          <dt>世界</dt>
          <dd>{result.worldId}</dd>
          <dt>国家</dt>
          <dd>{result.countryId}</dd>
          <dt>指令</dt>
          <dd>{result.commandId}</dd>
          <dt>指令指纹</dt>
          <dd className="break-all">{result.commandFingerprint}</dd>
          <dt>事件</dt>
          <dd>{result.eventId}</dd>
          <dt>事件指纹</dt>
          <dd className="break-all">{result.eventFingerprint}</dd>
          <dt>事件序号</dt>
          <dd>{result.eventSequence}</dd>
          <dt>世界版本</dt>
          <dd>
            {result.before} → {result.after}
          </dd>
          <dt>模拟时刻</dt>
          <dd>{result.simTime}</dd>
        </dl>
      </details>
    </section>
  );
}
