import React, { useState } from "react";
import { Table } from "reactstrap";
import { formatDateTimeGt } from "utils/dateTimeHelper";
import { DIRECTIONS, costSourceLabel, fmtDay, fmtMoney, fmtNum } from "utils/kardexModel";
import "./kardexDesign.css";

const isTransfer = (row) =>
  (row.type === "TRANSFER_IN" || row.type === "TRANSFER_OUT") && row.referenceId && row.referenceType === "TRANSFER";

/** Qué columnas llevan los datos: material, producto o archivo histórico; con o sin costos y lotes. */
function columnPlan({ showItem, showValue, showLots }) {
  const plan = [
    { key: "date", label: "Fecha", width: showValue ? "9%" : showItem ? "11%" : "13%", sortable: true },
    { key: "move", label: "Movimiento", width: showValue ? (showItem ? "21%" : "30%") : showItem ? "24%" : "36%" },
  ];
  if (showItem) plan.push({ key: "item", label: "Ítem", width: showValue ? "17%" : "21%" });
  plan.push(
    { key: "in", label: "Entra", width: "7%", numeric: true },
    { key: "out", label: "Sale", width: "7%", numeric: true },
    { key: "saldo", label: "Saldo", width: "9%", numeric: true }
  );
  if (showValue) {
    plan.push(
      { key: "unit", label: "Costo c/u", width: "9%", numeric: true },
      { key: "value", label: "Valor", width: "10%", numeric: true },
      { key: "balanceValue", label: "Saldo en Q", width: "11%", numeric: true }
    );
  }
  if (showLots) plan.push({ key: "more", label: "", width: "4%" });
  return plan;
}

function NoCost({ row }) {
  return (
    <span className="kdx-zero" title={costSourceLabel(row)}>
      {row.costSource === "PACKAGING" ? "Empaque" : "sin costo"}
    </span>
  );
}

function QtyCell({ value, kind }) {
  if (!value) return <span className="kdx-zero">—</span>;
  return <span className={kind === "in" ? "kdx-in" : "kdx-out"}>{kind === "in" ? "+" : "−"}{fmtNum(value)}</span>;
}

function ItemCell({ row, itemKind, showName, showLocation }) {
  if (itemKind === "material") {
    return (
      <>
        <span className="kdx-main">{row.name || "—"}</span>
        <span className="kdx-sub">{[row.code, row.unit].filter(Boolean).join(" · ")}</span>
      </>
    );
  }
  const primary = showName ? row.name || "—" : row.color || row.code || "—";
  const secondary = [
    showName ? row.code : "",
    showName ? row.color : "",
    row.size ? `Talla ${row.size}` : "",
    showLocation ? (row.location ? `${row.location}${row.locationCode ? ` (${row.locationCode})` : ""}` : "") : "",
  ].filter(Boolean);
  return (
    <>
      <span className="kdx-main">{primary}</span>
      <span className="kdx-sub">{secondary.join(" · ")}</span>
    </>
  );
}

/**
 * Tabla del kardex: una fila por movimiento con Entra, Sale y Saldo, y los lotes FIFO al abrir la fila.
 * Las columnas son las mismas en materiales, producto y archivo histórico.
 */
function KardexTable({
  rows,
  sortDir = "desc",
  onToggleSort,
  showItem = true,
  itemKind = "product",
  showName = true,
  showLocation = false,
  showValue = true,
  onOpenTransfer,
  dim = false,
}) {
  const [open, setOpen] = useState({});
  const showLots = rows.some((r) => r.lots && r.lots.length > 0);
  const plan = columnPlan({ showItem, showValue, showLots });
  const toggle = (key) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="kdx-table-wrap" style={dim ? { opacity: 0.55 } : undefined}>
      <Table className="kdx-table" hover={false}>
        <colgroup>
          {plan.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {plan.map((c) => (
              <th
                key={c.key}
                className={c.numeric ? "kdx-num" : ""}
                aria-sort={c.sortable ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
              >
                {c.sortable && onToggleSort ? (
                  <button type="button" onClick={onToggleSort} title="Cambiar el orden por fecha">
                    {c.label}
                    <span aria-hidden="true">{sortDir === "asc" ? "▲" : "▼"}</span>
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const dir = DIRECTIONS[row.direction];
            const hasLots = row.lots && row.lots.length > 0;
            const expanded = !!open[row.key];
            const detail = [row.description, row.fifo ? `FIFO: ${row.fifo}` : ""].filter(Boolean).join(" · ");
            return (
              <React.Fragment key={row.key}>
                <tr className="kdx-row">
                  <td className="text-nowrap">
                    <span className="kdx-main" style={{ fontWeight: 600 }}>{fmtDay(row.date)}</span>
                    <span className="kdx-sub">{formatDateTimeGt(row.date, { year: undefined, month: undefined, day: undefined })}</span>
                  </td>
                  <td>
                    <span className="kdx-dir" style={{ color: dir.color, background: dir.bg }}>
                      {row.typeLabel}
                    </span>
                    <span className="kdx-sub" title={detail}>
                      {row.reference && <span className="kdx-ref">{row.reference}</span>}
                      {row.reference && row.description ? " · " : ""}
                      {row.description}
                    </span>
                    {isTransfer(row) && onOpenTransfer && (
                      <button type="button" className="kdx-link" onClick={() => onOpenTransfer(row.referenceId)}>
                        Ver transferencia
                      </button>
                    )}
                    {row.archive && <span className="kdx-sub">Limpieza {row.archive}</span>}
                  </td>
                  {showItem && (
                    <td>
                      <ItemCell row={row} itemKind={itemKind} showName={showName} showLocation={showLocation} />
                    </td>
                  )}
                  <td className="kdx-num">
                    <QtyCell value={row.qtyIn} kind="in" />
                  </td>
                  <td className="kdx-num">
                    <QtyCell value={row.qtyOut} kind="out" />
                  </td>
                  <td className={`kdx-num${row.balanceBreak ? " kdx-break" : ""}`}>
                    <span className="kdx-saldo">
                      {row.balanceBreak && (
                        <span
                          className="kdx-break-icon"
                          role="img"
                          aria-label="El saldo no cuadra"
                          title={
                            row.previousBalance !== null
                              ? `No cuadra: el movimiento anterior dejó ${fmtNum(row.previousBalance)} y este empieza en ${fmtNum(row.before)}.`
                              : "No cuadra: antes + cantidad no da el saldo después."
                          }
                        >
                          ⚠
                        </span>
                      )}
                      {row.after === null ? "—" : fmtNum(row.after)}
                    </span>
                    {row.before !== null && <span className="kdx-sub">antes {fmtNum(row.before)}</span>}
                  </td>
                  {showValue && (
                    <>
                      <td className="kdx-num">
                        {row.hasCost ? (
                          <>
                            <span className="kdx-main">{fmtMoney(row.unitCost)}</span>
                            <span className="kdx-sub" title={costSourceLabel(row)}>
                              {row.costSource === "VERSION" && row.costFrom ? `desde ${fmtDay(row.costFrom)}` : costSourceLabel(row)}
                            </span>
                          </>
                        ) : (
                          <NoCost row={row} />
                        )}
                      </td>
                      <td className="kdx-num">
                        {row.hasCost && row.value ? (
                          <span className={row.change > 0 ? "kdx-in" : row.change < 0 ? "kdx-out" : "kdx-main"}>
                            {row.change > 0 ? "+" : row.change < 0 ? "−" : ""}
                            {fmtMoney(row.value)}
                          </span>
                        ) : (
                          <span className="kdx-zero">—</span>
                        )}
                      </td>
                      <td className="kdx-num">
                        {row.hasCost && row.balanceValue !== null ? (
                          <span className="kdx-saldo">{fmtMoney(row.balanceValue)}</span>
                        ) : (
                          <span className="kdx-zero">—</span>
                        )}
                      </td>
                    </>
                  )}
                  {showLots && (
                  <td className="text-center">
                    {hasLots && (
                      <button
                        type="button"
                        className="kdx-chevron"
                        aria-expanded={expanded}
                        aria-label={expanded ? "Ocultar lotes" : "Ver lotes que quedan"}
                        title={expanded ? "Ocultar lotes" : "Ver lotes que quedan (FIFO)"}
                        onClick={() => toggle(row.key)}
                      >
                        {expanded ? "▾" : "▸"}
                      </button>
                    )}
                  </td>
                  )}
                </tr>
                {hasLots && expanded && (
                  <tr className="kdx-lots">
                    <td colSpan={plan.length}>
                      <h6>Lotes que quedan después de este movimiento (el más antiguo se consume primero)</h6>
                      <table>
                        <thead>
                          <tr>
                            <th>Entró el</th>
                            <th className="kdx-num">Cantidad</th>
                            <th className="kdx-num">Costo c/u</th>
                            <th className="kdx-num">Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.lots.map((l, i) => (
                            <tr key={i}>
                              <td>{fmtDay(l.date)}</td>
                              <td className="kdx-num">{fmtNum(l.quantity)}</td>
                              <td className="kdx-num">{fmtMoney(l.unitCost)}</td>
                              <td className="kdx-num">{fmtMoney(l.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}

export default KardexTable;
