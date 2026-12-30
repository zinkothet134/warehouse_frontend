import "./SupplierShareSlip.css";

function SlipTable({headers,rows,empty,kind}) {
  return <div className="ss-share-table-wrap">
    <table className={"ss-share-table ss-share-"+kind}>
      <colgroup>{headers.map((_,i)=><col key={i}/>)}</colgroup>
      <thead><tr>{headers.map((h,i)=><th scope="col" key={h} className={i===headers.length-1||(kind==="purchases"&&i>=2)?"numeric":""}>{h}</th>)}</tr></thead>
      <tbody>{rows.length?rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} className={j===headers.length-1||(kind==="purchases"&&j>=2)?"numeric":""}>{v}</td>)}</tr>):
        <tr><td colSpan={headers.length} className="ss-share-empty">{empty}</td></tr>}</tbody>
    </table>
  </div>;
}
export default function SupplierShareSlip({slip}) {
  return <article className="ss-share-slip" aria-label={slip.title}>
    <header className="ss-share-header">
      <div className="ss-share-brand">{slip.businessName}</div>
      <h2>{slip.title}</h2>
      <div className="ss-share-meta">
        <div><span>{slip.supplierLabel}</span><strong>{slip.supplierName}</strong></div>
        <div><span>{slip.issuedLabel}</span><strong>{slip.issued}</strong></div>
      </div>
      <div className="ss-share-period">{slip.datesLabel}: {slip.dates} · {slip.scope}</div>
    </header>
    <section className="ss-share-section">
      <div className="ss-share-heading"><h3>{slip.purchaseTitle}</h3><span>{slip.currency}</span></div>
      <SlipTable headers={slip.purchaseHeaders} rows={slip.purchases} empty={slip.empty} kind="purchases"/>
    </section>
    <section className="ss-share-section">
      <div className="ss-share-heading"><h3>{slip.transactionTitle}</h3><span>{slip.currency}</span></div>
      <SlipTable headers={slip.transactionHeaders} rows={slip.transactions} empty={slip.empty} kind="transactions"/>
    </section>
    <section className="ss-share-recap">
      <h3>{slip.summaryTitle}</h3>
      <dl>{slip.summary.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="ss-share-due"><strong>{slip.dueLabel}</strong><b>{slip.due} <small>{slip.currency}</small></b></div>
      {slip.currentDue && <div className="ss-share-extra"><span>{slip.currentDue[0]}</span><strong>{slip.currentDue[1]} {slip.currency}</strong></div>}
    </section>
    {slip.warnings.length>0&&<aside className="ss-share-warning">{slip.warnings.map(w=><p key={w}>{w}</p>)}</aside>}
    <footer>{slip.note}</footer>
  </article>;
}
