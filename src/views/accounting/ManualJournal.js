import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import * as XLSX from "xlsx";
import {
  createJournalEntry,
  createLedgerAccount,
  getJournalEntries,
  getLedgerAccounts,
  updateLedgerAccount,
  voidJournalEntry,
} from "services/manualJournalService";
import { getCostCenters } from "services/costCenterService";
import { enterMovesNext, Kbd, useHotkeys } from "hooks/useKeyboard";
import { showError, showSuccess } from "utils/notificationHelper";
import "./SupplierPayments.css";
import "./ManualJournal.css";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const STATUS = [
  { key: "ACTIVO", label: "Vigentes" },
  { key: "ANULADO", label: "Anuladas" },
  { key: "", label: "Todas" },
];

const fmtDate = (iso) => {
  if (!iso) return "—";
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const fmtMoney = (n) =>
  `Q ${Number(n || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const toCents = (text) => {
  const raw = String(text ?? "").replace(/,/g, "").replace(/^Q\s*/i, "").trim();
  if (!raw) return 0;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value * 100) : NaN;
};
const firstOfMonth = (iso) => `${String(iso).slice(0, 7)}-01`;
const emptyLine = () => ({ key: Math.random().toString(36).slice(2), account: "", description: "", costCenterId: "", debit: "", credit: "" });
/** «1.1.1.01 — Caja» o «1.1.1.01» → «1.1.1.01». */
const codeOf = (text) => String(text || "").split(" — ")[0].replace(/\s+/g, "").toUpperCase();

export default function ManualJournal() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState({ from: "", to: "" });
  const [status, setStatus] = useState("ACTIVO");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);
  const [accounts, setAccounts] = useState({ rows: [], canEdit: false });
  const [costCenters, setCostCenters] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState(null);
  const searchRef = useRef(null);

  const load = useCallback(async (from, to) => {
    try {
      const result = await getJournalEntries(from, to);
      setData(result);
      setRange({ from: result.from, to: result.to });
    } catch (e) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    try {
      setAccounts(await getLedgerAccounts());
    } catch (e) {
      showError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    loadAccounts();
    getCostCenters().then((list) => setCostCenters(Array.isArray(list) ? list : [])).catch(() => setCostCenters([]));
  }, [load, loadAccounts]);

  const accountByCode = useMemo(() => new Map(accounts.rows.map((a) => [a.code, a])), [accounts]);
  const activeAccounts = useMemo(() => accounts.rows.filter((a) => a.active), [accounts]);

  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (data?.rows || []).filter((r) => {
      if (status && r.status !== status) return false;
      if (!text) return true;
      return [r.number, r.description, r.reference, ...(r.lines || []).flatMap((l) => [l.accountCode, l.accountName, l.description])]
        .some((v) => String(v || "").toLowerCase().includes(text));
    });
  }, [data, status, query]);

  // ------------------------------------------------------------------ Nueva partida

  const openNew = () => {
    if (!data?.canCreate) return;
    setForm({ entryDate: data.today, reference: "", description: "", lines: [emptyLine(), emptyLine()] });
  };

  const totals = useMemo(() => {
    if (!form) return { debit: 0, credit: 0, bad: false };
    let debit = 0;
    let credit = 0;
    let bad = false;
    form.lines.forEach((l) => {
      const d = toCents(l.debit);
      const c = toCents(l.credit);
      if (Number.isNaN(d) || Number.isNaN(c)) bad = true;
      else {
        debit += d;
        credit += c;
      }
    });
    return { debit, credit, bad };
  }, [form]);
  const difference = totals.debit - totals.credit;

  const setField = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const setLine = (key, name, value) =>
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, [name]: value };
        // Una línea va al Debe o al Haber: escribir en uno limpia el otro.
        if (name === "debit" && value.trim()) next.credit = "";
        if (name === "credit" && value.trim()) next.debit = "";
        return next;
      }),
    }));

  /** Agrega una línea con lo que falta para cuadrar, del lado que corresponde. */
  const addLine = () =>
    setForm((f) => {
      const line = emptyLine();
      if (difference > 0) line.credit = (difference / 100).toFixed(2);
      if (difference < 0) line.debit = (-difference / 100).toFixed(2);
      return { ...f, lines: [...f.lines, line] };
    });
  const removeLine = (key) => setForm((f) => ({ ...f, lines: f.lines.length > 1 ? f.lines.filter((l) => l.key !== key) : f.lines }));

  const submit = async (event) => {
    event?.preventDefault?.();
    if (saving || !form) return;
    if (!form.entryDate) return showError("Indique la fecha de la partida.");
    if (!form.description.trim()) return showError("Indique la descripción de la partida.");
    if (totals.bad) return showError("Hay un monto que no es un número.");
    const lines = form.lines.filter((l) => l.account.trim() || toCents(l.debit) || toCents(l.credit) || l.description.trim());
    if (lines.length < 2) return showError("La partida necesita al menos dos líneas.");
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      const code = codeOf(l.account);
      if (!code) return showError(`Línea ${i + 1}: indique la cuenta.`);
      if (!accountByCode.has(code)) return showError(`Línea ${i + 1}: la cuenta ${code} no está en el catálogo. Agréguela en «Catálogo de cuentas».`);
      if (!toCents(l.debit) && !toCents(l.credit)) return showError(`Línea ${i + 1}: ponga el monto al Debe o al Haber.`);
    }
    if (difference !== 0) return showError(`La partida no cuadra: diferencia ${fmtMoney(Math.abs(difference) / 100)}.`);
    setSaving(true);
    try {
      const saved = await createJournalEntry({
        entryDate: form.entryDate,
        description: form.description.trim(),
        reference: form.reference.trim() || null,
        lines: lines.map((l) => ({
          accountCode: codeOf(l.account),
          description: l.description.trim() || null,
          costCenterId: l.costCenterId ? Number(l.costCenterId) : null,
          debit: toCents(l.debit) / 100,
          credit: toCents(l.credit) / 100,
        })),
      });
      showSuccess(`Partida ${saved.number} guardada.`);
      setForm(null);
      setOpen(saved.id);
      const inRange = saved.entryDate >= range.from && saved.entryDate <= range.to;
      await load(inRange ? range.from : firstOfMonth(saved.entryDate), inRange ? range.to : saved.entryDate);
    } catch (e) {
      showError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const voidEntry = async (entry) => {
    const reason = window.prompt(
      `Anular ${entry.number} por ${fmtMoney(entry.total)}.\nSe registra la partida al revés con la fecha de hoy.\n\nMotivo de la anulación:`
    );
    if (reason === null) return;
    if (!reason.trim()) return showError("Indique el motivo de la anulación.");
    try {
      await voidJournalEntry(entry.id, reason.trim());
      showSuccess(`Partida ${entry.number} anulada.`);
      await load(range.from, range.to);
    } catch (e) {
      showError(e.message);
    }
  };

  const exportExcel = () => {
    const sheet = rows.flatMap((r) =>
      (r.lines || []).map((l) => ({
        Partida: r.number,
        Fecha: r.entryDate,
        Estado: r.status === "ANULADO" ? "Anulada" : "Vigente",
        Descripción: r.description,
        Referencia: r.reference || "",
        Cuenta: l.accountCode,
        "Nombre de la cuenta": l.accountName,
        "Detalle de la línea": l.description || "",
        "Centro de costo": l.costCenterName || "",
        Debe: Number(l.debit),
        Haber: Number(l.credit),
      }))
    );
    if (!sheet.length) return showError("No hay partidas para exportar.");
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(sheet), "Partidas");
    XLSX.writeFile(book, `partidas-${range.from}-a-${range.to}.xlsx`);
  };

  // ------------------------------------------------------------------ Catálogo

  const openCatalog = () => setCatalog({ query: "", code: "", name: "", busy: false });

  const addAccount = async (event) => {
    event?.preventDefault?.();
    if (!catalog.code.trim() || !catalog.name.trim()) return showError("Indique el código y el nombre de la cuenta.");
    setCatalog((c) => ({ ...c, busy: true }));
    try {
      const created = await createLedgerAccount({ code: catalog.code.trim(), name: catalog.name.trim() });
      showSuccess(`Cuenta ${created.code} agregada.`);
      setCatalog((c) => ({ ...c, code: "", name: "", busy: false }));
      await loadAccounts();
    } catch (e) {
      showError(e.message);
      setCatalog((c) => ({ ...c, busy: false }));
    }
  };

  const renameAccount = async (account) => {
    const name = window.prompt(`Nuevo nombre para ${account.code}:`, account.name);
    if (name === null || !name.trim() || name.trim() === account.name) return;
    try {
      await updateLedgerAccount(account.id, { name: name.trim() });
      await loadAccounts();
    } catch (e) {
      showError(e.message);
    }
  };

  const toggleAccount = async (account) => {
    try {
      await updateLedgerAccount(account.id, { active: !account.active });
      await loadAccounts();
    } catch (e) {
      showError(e.message);
    }
  };

  const catalogRows = useMemo(() => {
    const text = (catalog?.query || "").trim().toLowerCase();
    return accounts.rows.filter((a) => !text || a.code.toLowerCase().includes(text) || a.name.toLowerCase().includes(text));
  }, [accounts, catalog]);

  useHotkeys({
    n: () => openNew(),
    c: () => openCatalog(),
    "/": () => searchRef.current?.focus(),
  }, { enabled: !form && !catalog });

  // ------------------------------------------------------------------ Vista

  if (loading) {
    return <div className="content"><div className="spy-empty"><Spinner size="sm" /> Cargando partidas…</div></div>;
  }
  if (!data) {
    return <div className="content"><div className="spy-empty">No se pudieron cargar las partidas.</div></div>;
  }

  const vigentes = (data.rows || []).filter((r) => r.status === "ACTIVO");
  const cards = [
    { label: "Partidas vigentes", value: vigentes.length, hint: `del ${fmtDate(range.from)} al ${fmtDate(range.to)}` },
    { label: "Total movido", value: fmtMoney(vigentes.reduce((s, r) => s + Number(r.total), 0)), hint: "suma del Debe de las vigentes" },
    { label: "Anuladas", value: (data.rows || []).length - vigentes.length, hint: "con su reversa registrada", color: "#9a3414" },
    { label: "Cuentas en el catálogo", value: activeAccounts.length, hint: `${accounts.rows.length - activeAccounts.length} desactivadas` },
  ];

  return (
    <div className="content">
      <div className="spy">
        <div className="spy-head">
          <div>
            <h4>Partidas contables</h4>
            <p>
              Asientos que registra Contabilidad a mano: ajustes, provisiones, depreciaciones, partida de apertura.
              Cada partida debe cuadrar (Debe = Haber). No se editan: si hay un error se anula y se hace otra.
              También salen en Asientos Contables.
            </p>
          </div>
          <div className="spy-head-actions">
            <button type="button" className="spy-btn" onClick={openCatalog}>Catálogo de cuentas <Kbd>C</Kbd></button>
            <button type="button" className="spy-btn" onClick={exportExcel}>Excel</button>
            {data.canCreate && (
              <button type="button" className="spy-btn primary" onClick={openNew}>Nueva partida <Kbd>N</Kbd></button>
            )}
          </div>
        </div>

        <div className="spy-cards">
          {cards.map((c) => (
            <div className="spy-card" key={c.label}>
              <div className="spy-card-label">{c.label}</div>
              <div className="spy-card-value" style={c.color ? { color: c.color } : undefined}>{c.value}</div>
              <div className="spy-card-hint">{c.hint}</div>
            </div>
          ))}
        </div>

        <div className="spy-panel">
          <div className="spy-tools">
            <div className="mj-range">
              <label htmlFor="mj-from">Desde</label>
              <Input id="mj-from" type="date" bsSize="sm" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
              <label htmlFor="mj-to">Hasta</label>
              <Input id="mj-to" type="date" bsSize="sm" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
              <button type="button" className="spy-btn" onClick={() => load(range.from, range.to)}>Ver</button>
            </div>
            <div className="spy-chips" role="group" aria-label="Estado">
              {STATUS.map((s) => (
                <button type="button" key={s.key || "all"} className={`spy-chip ${status === s.key ? "on" : ""}`} onClick={() => setStatus(s.key)}>
                  {s.label}
                </button>
              ))}
            </div>
            <input ref={searchRef} type="search" className="spy-search" placeholder="Buscar partida, cuenta o descripción  ( / )"
              aria-label="Buscar partida" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>

          <div className="spy-scroll">
            <table className="spy-table" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th>PARTIDA</th>
                  <th>FECHA</th>
                  <th>DESCRIPCIÓN</th>
                  <th className="spy-num">TOTAL</th>
                  <th>REGISTRÓ</th>
                  <th style={{ textAlign: "left" }}>ESTADO</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <React.Fragment key={r.id}>
                    <tr className={open === r.id ? "spy-row-on" : ""} style={{ cursor: "pointer" }} onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td><div className="spy-name">{r.number}</div><div className="spy-sub">{(r.lines || []).length} líneas</div></td>
                      <td>{fmtDate(r.entryDate)}</td>
                      <td>{r.description}{r.reference && <div className="spy-sub">Ref. {r.reference}</div>}</td>
                      <td className="spy-num">{fmtMoney(r.total)}</td>
                      <td className="spy-sub">{r.createdByName || "—"}</td>
                      <td style={{ textAlign: "left", whiteSpace: "nowrap" }}>
                        <span className={`spy-badge ${r.status === "ANULADO" ? "spy-s-VENCIDA" : "spy-s-AL_DIA"}`}>
                          {r.status === "ANULADO" ? "Anulada" : "Vigente"}
                        </span>
                        {data.canVoid && r.status === "ACTIVO" && (
                          <button type="button" className="spy-linkbtn" style={{ marginLeft: 6 }}
                            onClick={(e) => { e.stopPropagation(); voidEntry(r); }}>Anular</button>
                        )}
                      </td>
                    </tr>
                    {open === r.id && (
                      <tr>
                        <td colSpan={6} className="mj-detail">
                          {r.status === "ANULADO" && (
                            <div className="mj-void">Anulada el {fmtDate(r.voidedAt)}: {r.voidReason}</div>
                          )}
                          <table className="mj-lines">
                            <thead>
                              <tr><th>Cuenta</th><th>Detalle</th><th>Centro de costo</th><th className="spy-num">Debe</th><th className="spy-num">Haber</th></tr>
                            </thead>
                            <tbody>
                              {(r.lines || []).map((l, i) => (
                                <tr key={i}>
                                  <td><span className="mj-code">{l.accountCode}</span> {l.accountName}</td>
                                  <td className="spy-sub">{l.description}</td>
                                  <td className="spy-sub">{l.costCenterName || ""}</td>
                                  <td className="spy-num">{Number(l.debit) ? fmtMoney(l.debit) : ""}</td>
                                  <td className="spy-num">{Number(l.credit) ? fmtMoney(l.credit) : ""}</td>
                                </tr>
                              ))}
                              <tr className="mj-sum">
                                <td colSpan={3}>Sumas iguales</td>
                                <td className="spy-num">{fmtMoney(r.total)}</td>
                                <td className="spy-num">{fmtMoney(r.total)}</td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                {!rows.length && (
                  <tr><td colSpan={6} className="spy-empty">No hay partidas en este rango.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <datalist id="mj-accounts">
        {activeAccounts.map((a) => <option key={a.id} value={a.code}>{a.name}</option>)}
      </datalist>

      <Modal isOpen={!!form} size="xl" toggle={() => !saving && setForm(null)} className="spy-modal">
        <form onSubmit={submit} onKeyDown={enterMovesNext}>
          <ModalHeader toggle={() => !saving && setForm(null)}>Nueva partida</ModalHeader>
          <ModalBody>
            {form && (
              <div className="spy-form">
                <div className="mj-headgrid">
                  <div className="spy-field">
                    <label htmlFor="mj-date">Fecha</label>
                    <Input id="mj-date" type="date" value={form.entryDate} onChange={(e) => setField("entryDate", e.target.value)} autoFocus />
                  </div>
                  <div className="spy-field">
                    <label htmlFor="mj-ref">Referencia <span className="spy-sub">(opcional)</span></label>
                    <Input id="mj-ref" value={form.reference} maxLength={100} placeholder="Factura, póliza, recibo…" onChange={(e) => setField("reference", e.target.value)} />
                  </div>
                  <div className="spy-field mj-wide">
                    <label htmlFor="mj-desc">Descripción</label>
                    <Input id="mj-desc" value={form.description} maxLength={500} placeholder="Ej.: Depreciación de mobiliario noviembre" onChange={(e) => setField("description", e.target.value)} />
                  </div>
                </div>

                <table className="mj-edit">
                  <thead>
                    <tr>
                      <th style={{ width: "26%" }}>Cuenta</th>
                      <th>Detalle <span className="spy-sub">(opcional)</span></th>
                      <th style={{ width: "16%" }}>Centro de costo</th>
                      <th style={{ width: "13%" }} className="spy-num">Debe</th>
                      <th style={{ width: "13%" }} className="spy-num">Haber</th>
                      <th style={{ width: 36 }}><span className="sr-only">Quitar</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.lines.map((l, i) => {
                      const code = codeOf(l.account);
                      const account = code ? accountByCode.get(code) : null;
                      return (
                        <tr key={l.key}>
                          <td>
                            <Input list="mj-accounts" bsSize="sm" value={l.account} aria-label={`Cuenta línea ${i + 1}`}
                              placeholder="Código" onChange={(e) => setLine(l.key, "account", e.target.value)}
                              invalid={!!code && (!account || !account.active)} />
                            <div className={`mj-accname ${code && !account ? "bad" : ""}`}>
                              {code ? (account ? `${account.name}${account.active ? "" : " (desactivada)"}` : "No está en el catálogo") : " "}
                            </div>
                          </td>
                          <td>
                            <Input bsSize="sm" value={l.description} maxLength={500} aria-label={`Detalle línea ${i + 1}`}
                              onChange={(e) => setLine(l.key, "description", e.target.value)} />
                          </td>
                          <td>
                            <Input type="select" bsSize="sm" value={l.costCenterId} aria-label={`Centro de costo línea ${i + 1}`}
                              onChange={(e) => setLine(l.key, "costCenterId", e.target.value)}>
                              <option value="">—</option>
                              {costCenters.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}
                            </Input>
                          </td>
                          <td>
                            <Input bsSize="sm" inputMode="decimal" className="mj-amount" value={l.debit} aria-label={`Debe línea ${i + 1}`}
                              onChange={(e) => setLine(l.key, "debit", e.target.value)} invalid={Number.isNaN(toCents(l.debit))} />
                          </td>
                          <td>
                            <Input bsSize="sm" inputMode="decimal" className="mj-amount" value={l.credit} aria-label={`Haber línea ${i + 1}`}
                              onChange={(e) => setLine(l.key, "credit", e.target.value)} invalid={Number.isNaN(toCents(l.credit))} />
                          </td>
                          <td>
                            <button type="button" className="spy-linkbtn" tabIndex={-1} aria-label={`Quitar línea ${i + 1}`}
                              disabled={form.lines.length <= 1} onClick={() => removeLine(l.key)}>✕</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}>
                        <button type="button" className="spy-btn" onClick={addLine}>+ Agregar línea</button>
                        <span className="spy-sub" style={{ marginLeft: 8 }}>La línea nueva trae lo que falta para cuadrar.</span>
                      </td>
                      <td className="spy-num mj-total">{fmtMoney(totals.debit / 100)}</td>
                      <td className="spy-num mj-total">{fmtMoney(totals.credit / 100)}</td>
                      <td />
                    </tr>
                    <tr>
                      <td colSpan={3} />
                      <td colSpan={2} className={`spy-num mj-diff ${difference === 0 && totals.debit > 0 ? "ok" : "bad"}`}>
                        {difference === 0 && totals.debit > 0 ? "Cuadra" : `Diferencia ${fmtMoney(Math.abs(difference) / 100)}`}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
                <div className="spy-sub">
                  <Kbd>Enter</Kbd> pasa al siguiente campo · <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> guarda ·
                  escribir en Debe limpia Haber y al revés.
                </div>
              </div>
            )}
          </ModalBody>
          <ModalFooter>
            <button type="button" className="spy-btn plain" disabled={saving} onClick={() => setForm(null)}>Cancelar</button>
            <button type="submit" className="spy-btn primary" disabled={saving || difference !== 0 || totals.debit === 0}>
              {saving ? "Guardando…" : "Guardar partida"}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal isOpen={!!catalog} size="lg" toggle={() => !catalog?.busy && setCatalog(null)} className="spy-modal">
        <ModalHeader toggle={() => !catalog?.busy && setCatalog(null)}>Catálogo de cuentas</ModalHeader>
        <ModalBody>
          {catalog && (
            <div className="spy-form">
              {accounts.canEdit && (
                <form className="mj-newacc" onSubmit={addAccount} onKeyDown={enterMovesNext}>
                  <Input placeholder="Código, ej. 1.1.1.03" value={catalog.code} maxLength={50} aria-label="Código de la cuenta"
                    onChange={(e) => setCatalog((c) => ({ ...c, code: e.target.value }))} />
                  <Input placeholder="Nombre de la cuenta" value={catalog.name} maxLength={200} aria-label="Nombre de la cuenta"
                    onChange={(e) => setCatalog((c) => ({ ...c, name: e.target.value }))} />
                  <button type="submit" className="spy-btn primary" disabled={catalog.busy}>Agregar</button>
                </form>
              )}
              <input type="search" className="spy-search" style={{ width: "100%" }} placeholder="Buscar cuenta" aria-label="Buscar cuenta"
                value={catalog.query} onChange={(e) => setCatalog((c) => ({ ...c, query: e.target.value }))} />
              <div className="mj-catalog">
                <table className="mj-lines">
                  <tbody>
                    {catalogRows.map((a) => (
                      <tr key={a.id} className={a.active ? "" : "mj-off"}>
                        <td style={{ width: "28%" }}><span className="mj-code">{a.code}</span></td>
                        <td>{a.name}{!a.active && <span className="spy-sub"> · desactivada</span>}</td>
                        {accounts.canEdit && (
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <button type="button" className="spy-linkbtn" onClick={() => renameAccount(a)}>Renombrar</button>
                            <button type="button" className="spy-linkbtn" style={{ marginLeft: 8 }} onClick={() => toggleAccount(a)}>
                              {a.active ? "Desactivar" : "Activar"}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {!catalogRows.length && <tr><td className="spy-empty">No hay cuentas con ese texto.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="spy-sub">El código no se cambia porque ya puede tener asientos; si sobra, desactívela.</div>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <button type="button" className="spy-btn plain" onClick={() => setCatalog(null)}>Cerrar</button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
