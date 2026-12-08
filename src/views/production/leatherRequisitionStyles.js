/**
 * Estilos de «Cuero por entregar». Van con prefijo .lrq para no chocar con el tema.
 * Escritorio: cada producto es una fila de cuadrícula alineada con la cabecera única.
 * Teléfono (< 768 px): cada producto es una tarjeta, controles de 44 px y barra de entrega fija abajo.
 */
export const leatherRequisitionStyles = `
.lrq{--lrq-brown:#6d4c41;--lrq-brown-l:#efe7e3;--lrq-line:#e6e1dc;--lrq-muted:#7a726b;--lrq-ok:#2e7d32;--lrq-ok-l:#e3f3e5;
  --lrq-bad:#c62828;--lrq-bad-l:#fdecea;--lrq-warn:#a86b00;--lrq-warn-l:#fff3d6;--lrq-info:#1565c0;--lrq-info-l:#e3effc;
  --lrq-cols:36px minmax(170px,1.6fr) 56px minmax(150px,1.3fr) 110px minmax(170px,1.2fr) 120px;
  color:#2b2723;font-size:14px}
.lrq *{box-sizing:border-box}
.lrq-sub{color:var(--lrq-muted);font-size:12.5px}
.lrq-short{color:var(--lrq-bad);font-weight:600}
.lrq-err{color:var(--lrq-bad);font-size:12.5px;font-weight:600;margin-top:4px}
.lrq-grow{flex:1 1 180px;min-width:0}
.lrq-full{width:100%}
.lrq-lbl{display:block;font-weight:700;font-size:13px;margin:10px 0 4px}
.lrq-link{background:none;border:0;color:var(--lrq-info);text-decoration:underline;cursor:pointer;padding:0;font-weight:600}

.lrq-input{height:38px;border:1px solid #cfc8c1;border-radius:8px;padding:0 10px;background:#fff;font-size:14px;max-width:100%}
.lrq-input:focus{outline:2px solid #bcaaa4;border-color:var(--lrq-brown)}
.lrq-c-deliver .lrq-input,.lrq-c-leather .lrq-input{width:100%}
.lrq-c-deliver .lrq-input+.lrq-input{margin-top:6px}

.lrq-btn{height:38px;border-radius:8px;border:1px solid var(--lrq-brown);background:var(--lrq-brown);color:#fff;font-weight:700;
  padding:0 16px;cursor:pointer;white-space:nowrap;font-size:13.5px}
.lrq-btn.ghost{background:#fff;color:var(--lrq-brown)}
.lrq-btn.go{background:var(--lrq-ok);border-color:var(--lrq-ok)}
.lrq-btn.sm{height:32px;padding:0 10px}
.lrq-btn[disabled]{opacity:.45;cursor:not-allowed}

.lrq-check{width:20px;height:20px;margin:0;cursor:pointer;accent-color:var(--lrq-brown);position:static;flex:0 0 auto}
.lrq-check-space{width:20px;flex:0 0 auto}

/* Resumen */
.lrq-kpis{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px}
.lrq-kpi{background:#fff;border:1px solid var(--lrq-line);border-radius:10px;padding:10px 14px;min-width:130px}
.lrq-kpi.warn{background:var(--lrq-warn-l);border-color:#f0d9a0}
.lrq-kpi-wide{flex:1 1 320px}
.lrq-kpi-n{font-size:24px;font-weight:800;line-height:1.1}
.lrq-kpi-l{color:var(--lrq-muted);font-size:12.5px}
.lrq-mats{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.lrq-mat{border:1px solid var(--lrq-line);background:var(--lrq-brown-l);color:#3e2c25;border-radius:999px;padding:4px 10px;
  font-size:12.5px;cursor:pointer}
.lrq-mat.static{cursor:default}
.lrq-mat.on{background:var(--lrq-brown);color:#fff;border-color:var(--lrq-brown)}
.lrq-mat.short{background:var(--lrq-bad-l);color:var(--lrq-bad);border-color:#f5c2bd}

/* Filtros */
.lrq-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.lrq-seg{display:inline-flex;border:1px solid #cfc8c1;border-radius:8px;overflow:hidden;background:#fff}
.lrq-seg button{border:0;background:#fff;padding:0 14px;height:38px;cursor:pointer;font-size:13.5px}
.lrq-seg button+button{border-left:1px solid #cfc8c1}
.lrq-seg button[aria-pressed="true"]{background:var(--lrq-brown);color:#fff;font-weight:700}
.lrq-note{background:var(--lrq-info-l);color:#0d3c73;border-radius:8px;padding:8px 12px;font-size:13px;margin-bottom:10px}

/* Cabecera de columnas (una sola) */
.lrq-cols{display:grid;grid-template-columns:var(--lrq-cols);gap:10px;padding:0 14px 6px;color:var(--lrq-muted);
  font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}

/* Tarea */
.lrq-task{background:#fff;border:1px solid var(--lrq-line);border-left:5px solid #bcaaa4;border-radius:10px;margin-bottom:10px;overflow:hidden}
.lrq-task.is-late{border-left-color:var(--lrq-bad)}
.lrq-task.is-all{border-left-color:var(--lrq-ok)}
.lrq-task-h{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 14px;background:#faf8f6;border-bottom:1px solid var(--lrq-line)}
.lrq-task-title{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;flex:1 1 260px;min-width:0;background:none;border:0;padding:0;
  text-align:left;cursor:pointer;color:inherit}
.lrq-code{font-weight:800;font-size:15px}
.lrq-op{color:var(--lrq-muted);font-weight:600}
.lrq-cust{color:var(--lrq-muted);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.lrq-fam{font-size:11px;font-weight:800;border-radius:4px;padding:2px 6px;background:#e9e4df;color:#4e3b33}
.lrq-fam.opl{background:#1b5e20;color:#fff}
.lrq-fam.opck{background:#c62828;color:#fff}
.lrq-task-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-left:auto}
.lrq-chip{font-size:12px;border-radius:999px;padding:3px 10px;background:#eee9e4;color:#4e3b33;white-space:nowrap}
.lrq-chip.late{background:var(--lrq-bad-l);color:var(--lrq-bad);font-weight:700}
.lrq-chip.today{background:var(--lrq-warn-l);color:var(--lrq-warn);font-weight:700}
.lrq-chip.bad{background:var(--lrq-bad);color:#fff;font-weight:700}
.lrq-total{font-weight:800;font-size:15px;min-width:64px;text-align:right}
.lrq-caret{color:var(--lrq-muted);width:14px;text-align:center}

/* Producto */
.lrq-row{display:grid;grid-template-columns:var(--lrq-cols);gap:10px;align-items:center;padding:10px 14px;border-top:1px solid #f1ede9}
.lrq-row:first-child{border-top:0}
.lrq-row.is-click{cursor:pointer}
.lrq-row.is-click:hover{background:#fcfaf8}
.lrq-row.is-sel{background:#f6efe9}
.lrq-row.is-done{opacity:.65}
.lrq-prod{line-height:1.25}
.lrq-c-qty{font-weight:700}
.lrq-m-only{display:none}
.lrq-ft2{font-size:17px;font-weight:800}
.lrq-pill{display:inline-block;border-radius:999px;padding:3px 10px;font-size:11.5px;font-weight:800;text-transform:uppercase;letter-spacing:.03em}
.lrq-pill.pend{background:var(--lrq-warn-l);color:var(--lrq-warn)}
.lrq-pill.ok{background:var(--lrq-ok-l);color:var(--lrq-ok)}
.lrq-pill.bad{background:var(--lrq-bad-l);color:var(--lrq-bad)}
.lrq-pill.muted{background:#eee;color:#666}
.lrq-pill.info{background:var(--lrq-info-l);color:var(--lrq-info)}

.lrq-empty{background:#fff;border:1px dashed #d8d1ca;border-radius:10px;padding:28px;text-align:center;color:var(--lrq-muted)}
.lrq-empty-row{padding:14px;color:var(--lrq-muted)}
.lrq-history .lrq-rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;padding:10px}
.lrq-vale{border:1px solid var(--lrq-line);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:4px}
.lrq-vale .lrq-btn{align-self:flex-start;margin-top:4px}

/* Barra de entrega */
.lrq-bar{position:sticky;bottom:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:8px;
  background:#fff;border:1px solid var(--lrq-line);border-radius:10px;padding:10px 14px;box-shadow:0 -4px 14px rgba(0,0,0,.08)}
.lrq-bar.has-sel{border-color:#c8b5ad;background:#fffdfb}
.lrq-bar-info{flex:1 1 320px;min-width:0}
.lrq-bar-actions{display:flex;gap:8px;flex-wrap:wrap}
.lrq-confirm{margin:14px 0 8px;border:1px solid var(--lrq-line);border-radius:8px}
.lrq-confirm-row{display:flex;gap:10px;align-items:baseline;padding:8px 12px;border-top:1px solid #f1ede9}
.lrq-confirm-row:first-child{border-top:0}
.lrq-confirm-row span:first-child{flex:1}

/* Tableta: se quita la cabecera y las columnas se acomodan en dos líneas */
@media (max-width:1100px){
  .lrq{--lrq-cols:32px minmax(150px,1.4fr) 48px minmax(130px,1.2fr) 96px minmax(150px,1fr) 104px}
}
/* Teléfono */
@media (max-width:767px){
  .lrq{font-size:15px}
  .lrq-cols{display:none}
  .lrq-kpi{flex:1 1 40%;min-width:0}
  .lrq-kpi-wide{flex-basis:100%}
  .lrq-tools>*{flex:1 1 100%}
  .lrq-seg{display:flex}
  .lrq-seg button{flex:1;height:44px}
  .lrq-input,.lrq-btn{height:44px;font-size:16px}
  .lrq-check{width:26px;height:26px}
  .lrq-check-space{width:26px}
  .lrq-task-h{padding:12px}
  .lrq-task-meta{margin-left:36px;width:100%}
  .lrq-total{margin-left:auto}
  .lrq-row{grid-template-columns:30px 1fr auto;grid-template-areas:
      "check prod status"
      "check leather ft2"
      "check deliver deliver";
    row-gap:8px;padding:12px}
  .lrq-c-check{grid-area:check;align-self:start;padding-top:2px}
  .lrq-c-prod{grid-area:prod}
  .lrq-c-qty{display:none}
  .lrq-c-leather{grid-area:leather}
  .lrq-c-ft2{grid-area:ft2;text-align:right}
  .lrq-c-deliver{grid-area:deliver}
  .lrq-c-deliver:empty{display:none}
  .lrq-c-status{grid-area:status;text-align:right}
  .lrq-ft2{font-size:20px}
  .lrq-bar{position:fixed;left:0;right:0;bottom:0;border-radius:14px 14px 0 0;margin:0;padding:12px 14px calc(12px + env(safe-area-inset-bottom))}
  .lrq-bar-actions{width:100%}
  .lrq-bar-actions .lrq-btn{flex:1}
  .lrq-bar:not(.has-sel) .lrq-bar-info{display:none}
  .lrq-m-only{display:inline}
  .lrq-page{padding-bottom:120px}
}
`;
