import { escapeHtml } from "./productionOrderPrintHtml";

const fmt = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 3 }) : "—";
};

const fmtDateTime = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("es-GT", { dateStyle: "medium", timeStyle: "short" });
};

/** Abre el vale de requisición de cuero listo para imprimir y firmar. */
export function openLeatherRequisitionPrint(vale) {
  if (!vale) return;
  const lines = vale.lines || [];
  const rows = lines
    .map((l) => {
      const adjusted = l.expectedFt2 != null && l.deliveredFt2 != null && Number(l.expectedFt2) !== Number(l.deliveredFt2);
      const status = l.status === "ANULADA" ? " (anulada)" : "";
      return `<tr${l.status === "ANULADA" ? ' class="void"' : ""}>
        <td>${escapeHtml(l.taskCode || "")}${l.desk ? `<br><small>Mesa ${escapeHtml(String(l.desk))}</small>` : ""}</td>
        <td>${escapeHtml(l.productionOrderCode || "")}</td>
        <td><b>${escapeHtml(l.productCode || "")}</b> ${escapeHtml(l.colorName || "")}<br><small>${escapeHtml(l.productName || "")}</small></td>
        <td class="n">${l.quantity ?? ""}</td>
        <td>${escapeHtml(l.materialName || "—")}</td>
        <td class="n">${l.expectedFt2 != null ? fmt(l.expectedFt2) : "—"}</td>
        <td class="n"><b>${fmt(l.deliveredFt2)}</b>${status}</td>
        <td>${adjusted || l.note ? escapeHtml(l.note || "") : ""}</td>
      </tr>`;
    })
    .join("");
  const totals = (vale.totals || [])
    .map((t) => `<tr><td>${escapeHtml(t.materialName || "")}</td><td class="n"><b>${fmt(t.ft2)}</b></td></tr>`)
    .join("");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(vale.code || "Requisición de cuero")}</title>
  <style>
    body{font-family:Arial,sans-serif;padding:18px;color:#222;font-size:12px}
    h1{font-size:18px;margin:0}
    .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #333;padding-bottom:8px;margin-bottom:10px}
    .code{font-size:20px;font-weight:800}
    .meta td{padding:2px 10px 2px 0}
    table.t{width:100%;border-collapse:collapse;margin-top:8px}
    table.t th,table.t td{border:1px solid #bbb;padding:4px 6px;vertical-align:top}
    table.t th{background:#f0f0f0;text-align:left}
    .n{text-align:right;white-space:nowrap}
    tr.void td{color:#999;text-decoration:line-through}
    .sum{width:50%;margin-top:12px}
    .sign{display:flex;gap:60px;margin-top:50px}
    .sign div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px}
    small{color:#666}
  </style></head><body>
  <div class="head">
    <div><h1>Requisición de cuero</h1><div>Materiales → Producción</div></div>
    <div class="code">${escapeHtml(vale.code || "")}</div>
  </div>
  <table class="meta">
    <tr><td><b>Fecha:</b></td><td>${escapeHtml(fmtDateTime(vale.createdAt))}</td></tr>
    <tr><td><b>Entrega:</b></td><td>${escapeHtml(vale.deliveredBy || "")}</td></tr>
    <tr><td><b>Recibe:</b></td><td>${escapeHtml(vale.receivedBy || "")}</td></tr>
    ${vale.observations ? `<tr><td><b>Notas:</b></td><td>${escapeHtml(vale.observations)}</td></tr>` : ""}
  </table>
  <table class="t">
    <thead><tr><th>Tarea</th><th>OP</th><th>Producto</th><th class="n">Cant.</th><th>Cuero</th><th class="n">Receta ft²</th><th class="n">Entregado ft²</th><th>Nota</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <table class="t sum">
    <thead><tr><th>Total por cuero</th><th class="n">ft²</th></tr></thead>
    <tbody>${totals || '<tr><td colspan="2">Sin salidas del kardex</td></tr>'}</tbody>
  </table>
  <div class="sign"><div>Entrega (Materiales)</div><div>Recibe: ${escapeHtml(vale.receivedBy || "")}</div></div>
  <script>window.onload=function(){window.print();}</script>
  </body></html>`;
  const win = window.open("", "_blank");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}
