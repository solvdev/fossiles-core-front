import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import * as XLSX from "xlsx-js-style";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "components/ProtectedRoute";
import { isSidebarRouteVisible } from "utils/routePermissionAccess";
import PayrollRuns from "../PayrollRuns";
import { fmtDate } from "../payrollUi";
import {
  approvePayrollRun,
  createPayrollRun,
  getPayDays,
  getPayrollProfiles,
  getPayrollRun,
  getPayrollRuns,
  openPayrollDraft,
  recalculatePayrollRun,
} from "services/payrollService";

jest.mock("services/payrollService");
jest.mock("services/locationService");
jest.mock("utils/notificationHelper");
jest.mock("utils/defaultLandingRoute", () => ({ resolveDefaultLandingRoute: () => "/admin/dashboard-production" }));
jest.mock("xlsx-js-style", () => ({ ...jest.requireActual("xlsx-js-style"), writeFile: jest.fn() }));

const ALL = ["PLANILLA.CORRIDAS.VER", "PLANILLA.CORRIDAS.CREAR", "PLANILLA.CORRIDAS.APROBAR"];
let mockGranted = new Set(ALL);
const mockAllGroups = ["PLANTA", "ADMINISTRACION", "KIOSCOS"];
let mockGroups = mockAllGroups;
let mockSecondaryTabs = true;
const mockRefreshUserData = jest.fn();
jest.mock("contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { username: "operador" },
    initialized: true,
    loading: false,
    permissions: [...mockGranted],
    hasRole: () => false,
    refreshUserData: mockRefreshUserData,
    hasPermission: (code) => mockGranted.has(code),
    payrollAccess: {
      groups: mockGroups, canPrepare: mockGranted.has("PLANILLA.CORRIDAS.CREAR"),
      canApprove: mockGranted.has("PLANILLA.CORRIDAS.APROBAR"), canViewProfiles: mockSecondaryTabs,
      canEditProfiles: mockSecondaryTabs,
    },
  }),
}));

/** Fecha ISO de hoy más `days`: las fechas de pago se arman desde hoy para que la prueba no dependa del calendario. */
const shift = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const PAST = shift(-20);
const NEXT = shift(5);
const NEXT_PAY = shift(3);
const NEXT_START = shift(-10);

const cheque = {
  id: 1, employeeId: 11, employeeName: "ANA PRUEBA", position: "OPERARIO", employmentType: "PLANILLA",
  paymentMethod: "CHEQUE", bankAccount: null, monthlySalary: 4000, daysPaid: 15, baseSalary: 2000,
  bonification: 125, igssEmployee: 96.6, isr: 0, opiDiscount: 0, otherDeductions: 0, netPay: 2028.4,
  igssEmployer: 213.4, irtra: 20, intecap: 20, chequeNumber: null,
};
const transfer = {
  ...cheque, id: 2, employeeId: 12, employeeName: "BETO PRUEBA", paymentMethod: "TRANSFERENCIA BANCARIA",
  baseSalary: 1500, bonification: 0, igssEmployee: 0, netPay: 1500, igssEmployer: 0, irtra: 0, intecap: 0,
};
const draft = (overrides = {}) => ({
  id: 9, payGroup: "PLANTA", scheduledDate: PAST, payDate: PAST, periodStart: shift(-35),
  periodEnd: PAST, status: "BORRADOR", bankName: "BANCO G Y T CONTINENTAL", totalGross: 3625,
  totalDeductions: 96.6, totalNet: 3528.4, lines: [cheque, transfer], warnings: [], stale: false, ...overrides,
});

const buttonNames = () => screen.getAllByRole("button").map((button) => button.textContent.trim());

/** Fila del historial que empieza con ese número de planilla. */
const historyRow = async (id) => waitFor(() => {
  const found = screen.getAllByRole("row").find((row) => row.textContent.startsWith(String(id)));
  expect(found).toBeTruthy();
  return found;
});

async function submitPassword(buttonLabel, password = "clave-de-prueba") {
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Contraseña"), { target: { value: password } });
  await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: buttonLabel })); });
}

async function openRun(run) {
  getPayrollRuns.mockResolvedValue([{ ...run, lines: undefined }]);
  getPayrollRun.mockResolvedValue(run);
  openPayrollDraft.mockResolvedValue({ ...run, draftAccessToken: "token-de-prueba" });
  render(<PayrollRuns />);
  fireEvent.click(await historyRow(9));
  if (run.status === "BORRADOR") await submitPassword("Abrir borrador");
  await screen.findByText(/Planilla #9/);
}

beforeEach(() => {
  mockGranted = new Set(ALL);
  mockGroups = mockAllGroups;
  mockSecondaryTabs = true;
  getPayDays.mockResolvedValue([
    { payGroup: "PLANTA", scheduledDate: PAST, payDate: PAST, periodStart: shift(-35),
      periodEnd: PAST, runId: 9, runStatus: "BORRADOR" },
    { payGroup: "ADMINISTRACION", scheduledDate: NEXT, payDate: NEXT_PAY, periodStart: NEXT_START,
      periodEnd: NEXT, runId: null, runStatus: null },
  ]);
  getPayrollRuns.mockResolvedValue([{ ...draft(), lines: undefined }]);
});
afterEach(cleanup);

test.each([
  { groups: ["KIOSCOS"], granted: [], hasAccess: true },
  { groups: [], granted: [...ALL, "ADMIN_FULL_ACCESS"], hasAccess: false },
])("menú y ruta de Planillas dependen de la asignación de la cuenta ($hasAccess)", ({ groups, granted, hasAccess }) => {
  mockGroups = groups;
  mockGranted = new Set(granted);
  const route = { payrollRuns: true, permissions: { view: "PLANILLA.CORRIDAS.VER" } };
  expect(isSidebarRouteVisible(route, (code) => mockGranted.has(code), [], { groups })).toBe(hasAccess);

  render(
    <MemoryRouter initialEntries={["/admin/payroll/"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ProtectedRoute>
        <ProtectedRoute payrollRuns permission={route.permissions.view}>
          <span>Planilla asignada</span>
        </ProtectedRoute>
      </ProtectedRoute>
    </MemoryRouter>
  );
  if (hasAccess) expect(screen.getByText("Planilla asignada")).toBeInTheDocument();
  else expect(screen.getByText("Tu cuenta no tiene acceso a planillas.")).toBeInTheDocument();
});

test("una cuenta que solo tiene asignación de planilla aterriza en Planillas", () => {
  mockGroups = ["KIOSCOS"];
  mockGranted = new Set();
  render(
    <MemoryRouter initialEntries={["/admin/dashboard-production"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ProtectedRoute>
        <nav>Menú de módulos</nav>
        <Routes>
          <Route path="/admin/dashboard-production" element={<span>Datos de Producción</span>} />
          <Route path="/admin/payroll" element={
            <ProtectedRoute payrollRuns permission="PLANILLA.CORRIDAS.VER"><span>Planilla asignada</span></ProtectedRoute>
          } />
        </Routes>
      </ProtectedRoute>
    </MemoryRouter>
  );
  expect(screen.getByRole("navigation")).toBeInTheDocument();
  expect(screen.getByText("Planilla asignada")).toBeInTheDocument();
  expect(screen.queryByText("Datos de Producción")).not.toBeInTheDocument();
});

test("un borrador automático de Kioscos pide contraseña y permite corregirla o cancelar", async () => {
  mockGroups = ["KIOSCOS"];
  mockSecondaryTabs = false;
  const kiosk = draft({ payGroup: "KIOSCOS", scheduledDate: NEXT, payDate: NEXT_PAY, lines: [cheque] });
  getPayDays.mockResolvedValue([
    { payGroup: "KIOSCOS", scheduledDate: NEXT, payDate: NEXT_PAY, periodStart: NEXT_START,
      periodEnd: NEXT, runId: kiosk.id, runStatus: "BORRADOR" },
    { payGroup: "ADMINISTRACION", scheduledDate: NEXT, payDate: NEXT_PAY, periodStart: NEXT_START, periodEnd: NEXT },
  ]);
  getPayrollRuns.mockResolvedValue([{ ...kiosk, lines: undefined }, draft({ id: 10, lines: undefined })]);
  openPayrollDraft.mockRejectedValueOnce(new Error("No se pudo confirmar la contraseña de su cuenta."));
  openPayrollDraft.mockResolvedValueOnce({ ...kiosk, draftAccessToken: "token-de-prueba" });
  render(<PayrollRuns />);

  const open = await screen.findByRole("button", { name: "Abrir planilla #9" });
  expect(screen.queryByRole("region", { name: "Próximo pago de Administración" })).not.toBeInTheDocument();
  fireEvent.click(open);
  const dialog = await screen.findByRole("dialog", { name: "Abrir borrador #9" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(within(dialog).getByLabelText("Usuario")).toHaveValue("operador");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(openPayrollDraft).not.toHaveBeenCalled();

  fireEvent.click(open);
  await submitPassword("Abrir borrador", "clave-incorrecta");
  expect(await screen.findByText("No se pudo confirmar la contraseña de su cuenta.")).toBeInTheDocument();
  expect(screen.getByLabelText("Contraseña")).toHaveValue("");
  expect(screen.queryByText("ANA PRUEBA")).not.toBeInTheDocument();
  await submitPassword("Abrir borrador");
  expect(await screen.findByText("ANA PRUEBA")).toBeInTheDocument();
  expect(getPayrollRun).not.toHaveBeenCalled();
});

test("el próximo pago de cada grupo se ve en una tarjeta y solo quien prepara ve Preparar", async () => {
  createPayrollRun.mockResolvedValue(draft({ id: 10, payGroup: "ADMINISTRACION" }));
  render(<PayrollRuns />);
  expect(await screen.findByText(/antes de la fecha programada/)).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Próximo pago de Administración" })).toBeInTheDocument();
  expect(getPayDays).toHaveBeenCalledWith();

  const prepare = screen.getAllByRole("button", { name: "Preparar" });
  expect(prepare).toHaveLength(1);
  fireEvent.click(prepare[0]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText(new RegExp(`período del ${fmtDate(NEXT_START)} al ${fmtDate(NEXT)}`))).toBeInTheDocument();
  expect(createPayrollRun).not.toHaveBeenCalled();
  await submitPassword("Preparar");
  expect(createPayrollRun).toHaveBeenCalledWith({ payGroup: "ADMINISTRACION", scheduledDate: NEXT }, "clave-de-prueba");
  expect(await screen.findByText(/Planilla #10/)).toBeInTheDocument();

  cleanup();
  mockGranted = new Set(["PLANILLA.CORRIDAS.VER"]);
  render(<PayrollRuns />);
  await screen.findByText(/antes de la fecha programada/);
  expect(screen.queryByRole("button", { name: "Preparar" })).not.toBeInTheDocument();
});

test("un borrador muestra sus avisos y se aprueba con confirmación", async () => {
  approvePayrollRun.mockResolvedValue(draft({ status: "APROBADA" }));
  await openRun(draft({ warnings: ["Cobran por transferencia sin número de cuenta: 1"] }));
  expect(screen.getByText("Cobran por transferencia sin número de cuenta: 1")).toBeInTheDocument();
  const names = buttonNames();
  ["Recalcular", "Aprobar", "Fecha de pago", "Anular", "Excel"].forEach((name) => expect(names).toContain(name));
  ["Numerar cheques", "Registrar pago", "Vouchers", "Cheques"].forEach((name) => expect(names).not.toContain(name));

  fireEvent.click(screen.getByRole("button", { name: "Aprobar" }));
  const dialog = await screen.findByRole("dialog");
  await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Aprobar" })); });
  await waitFor(() => expect(approvePayrollRun).toHaveBeenCalledWith(9, "token-de-prueba"));
});

test("no ofrece aprobar un borrador desactualizado ni uno con alguien sin forma de pago", async () => {
  await openRun(draft({ stale: true }));
  expect(screen.getByText(/Recalcule para poder aprobar/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Aprobar" })).not.toBeInTheDocument();

  cleanup();
  await openRun(draft({ lines: [cheque, { ...transfer, paymentMethod: null }] }));
  expect(screen.getByText("Sin forma de pago")).toBeInTheDocument();
  expect(screen.getByText("1 pendiente bloquea")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Aprobar" })).not.toBeInTheDocument();
});

test("aprobada: sugiere el siguiente cheque y solo deja pagar con todos los cheques numerados", async () => {
  await openRun(draft({ status: "APROBADA", suggestedFirstChequeNumber: "00000130/GCF" }));
  expect(screen.getByText(/Faltan 1 números de cheque/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Vouchers" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Numerar cheques" }));
  expect(await screen.findByDisplayValue("00000130/GCF")).toBeInTheDocument();

  cleanup();
  await openRun(draft({ status: "APROBADA", lines: [{ ...cheque, chequeNumber: "00000130/GCF" }, transfer] }));
  const names = buttonNames();
  ["Registrar pago", "Vouchers", "Cheques", "Anular"].forEach((name) => expect(names).toContain(name));
});

test("anulada o sin colaboradores: no imprime ni ofrece aprobar", async () => {
  await openRun(draft({ status: "ANULADA", cancellationReason: "Error de cálculo",
    lines: [{ ...cheque, chequeNumber: "00000130/GCF" }, transfer] }));
  let names = buttonNames();
  ["Vouchers", "Cheques", "Aprobar", "Anular", "Numerar cheques"].forEach((name) => expect(names).not.toContain(name));
  expect(names).toContain("Excel");

  cleanup();
  await openRun(draft({ lines: [] }));
  names = buttonNames();
  expect(names).not.toContain("Aprobar");
  expect(names).toContain("Recalcular");
});

test("al volver de Fichas recarga la lista y la planilla abierta, y Fichas no se vuelve a montar", async () => {
  getPayrollProfiles.mockResolvedValue([]);
  await openRun(draft());
  expect(openPayrollDraft).toHaveBeenCalledTimes(1);
  const tab = (label) => screen.getByRole("tab", { name: label });

  fireEvent.click(tab("Fichas"));
  await waitFor(() => expect(getPayrollProfiles).toHaveBeenCalledTimes(1));
  openPayrollDraft.mockResolvedValue(draft({ stale: true, draftAccessToken: "renovado" }));
  await act(async () => { fireEvent.click(tab("Planillas")); });
  expect(screen.queryByText("ANA PRUEBA")).not.toBeInTheDocument();
  await submitPassword("Abrir borrador");
  expect(await screen.findByText(/Recalcule para poder aprobar/)).toBeInTheDocument();
  expect(openPayrollDraft).toHaveBeenCalledTimes(2);
  expect(getPayrollRun).not.toHaveBeenCalled();
  expect(getPayrollRuns).toHaveBeenCalledTimes(2);

  fireEvent.click(tab("Fichas"));
  await act(async () => { fireEvent.click(tab("Planillas")); });
  expect(getPayrollProfiles).toHaveBeenCalledTimes(1);
});

test("si se abren dos planillas seguidas queda la última aunque la primera responda después", async () => {
  let answerFirst;
  const first = draft({ status: "APROBADA" });
  const second = draft({ id: 10, payGroup: "ADMINISTRACION", status: "PAGADA" });
  getPayrollRuns.mockResolvedValue([{ ...first, lines: undefined }, { ...second, lines: undefined }]);
  getPayrollRun.mockImplementation((id) => (id === 9
    ? new Promise((resolve) => { answerFirst = () => resolve(first); })
    : Promise.resolve(second)));
  render(<PayrollRuns />);
  fireEvent.click(await historyRow(9));
  fireEvent.click(await historyRow(10));
  await screen.findByText(/Planilla #10/);
  await act(async () => { answerFirst(); });
  expect(screen.getByText(/Planilla #10/)).toBeInTheDocument();
  expect(screen.queryByText(/Planilla #9/)).not.toBeInTheDocument();
});

test("la planilla abierta ocupa la vista y Volver regresa al inicio", async () => {
  await openRun(draft());
  expect(screen.queryByText("Historial de planillas")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Volver a planillas/ }));
  expect(screen.getByText("Historial de planillas")).toBeInTheDocument();
  expect(screen.queryByText(/Planilla #9/)).not.toBeInTheDocument();
});

test("el calendario separa los grupos y esconde las fechas que pasaron sin planilla", async () => {
  getPayDays.mockResolvedValue([
    { payGroup: "PLANTA", scheduledDate: shift(-40), payDate: shift(-40), periodStart: shift(-55), periodEnd: shift(-40), runId: null, runStatus: null },
    { payGroup: "PLANTA", scheduledDate: shift(-20), payDate: shift(-20), periodStart: shift(-35), periodEnd: shift(-20), runId: 9, runStatus: "BORRADOR" },
    { payGroup: "ADMINISTRACION", scheduledDate: NEXT, payDate: NEXT_PAY, periodStart: NEXT_START, periodEnd: NEXT, runId: null, runStatus: null },
    { payGroup: "PLANTA", scheduledDate: shift(20), payDate: shift(20), periodStart: shift(6), periodEnd: shift(20), runId: null, runStatus: null },
    { payGroup: "PLANTA", scheduledDate: shift(35), payDate: shift(35), periodStart: shift(21), periodEnd: shift(35), runId: null, runStatus: null },
    { payGroup: "ADMINISTRACION", scheduledDate: shift(25), payDate: shift(25), periodStart: shift(10), periodEnd: shift(25), runId: null, runStatus: null },
  ]);
  render(<PayrollRuns />);
  const calendar = await screen.findByRole("region", { name: "Calendario de pagos" });
  expect(within(calendar).getAllByText("Paga el 5 y el 20")).toHaveLength(1);
  expect(within(calendar).getAllByText("Paga el 15 y fin de mes")).toHaveLength(2);
  // Una fecha futura por grupo; la del pasado sin planilla queda escondida hasta pedirla.
  expect(within(calendar).getAllByRole("button", { name: "Preparar" })).toHaveLength(2);
  fireEvent.click(within(calendar).getByRole("button", { name: "Ver fechas anteriores sin planilla (1)" }));
  expect(within(calendar).getAllByRole("button", { name: "Preparar" })).toHaveLength(3);
});

test("el siguiente paso y los avisos llevan a Fichas con el filtro de la planilla", async () => {
  getPayrollProfiles.mockResolvedValue([]);
  await openRun(draft({ lines: [cheque, { ...transfer, paymentMethod: null }], warnings: ["Sin departamento en la ficha: 1"] }));
  expect(screen.getAllByText("1 colaborador sin forma de pago").length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: "Revisar en Fichas" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Completar en Fichas" }));
  await waitFor(() => expect(getPayrollProfiles).toHaveBeenCalled());
  expect(await screen.findByRole("button", { name: /Fichas con avisos/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByDisplayValue("Planta")).toBeInTheDocument();
});

test("recalcular atenúa la tabla y resume lo que cambió", async () => {
  let finish;
  recalculatePayrollRun.mockImplementation(() => new Promise((resolve) => {
    finish = () => resolve(draft({ totalNet: 3628.4, lines: [{ ...cheque, netPay: 2128.4 }, transfer] }));
  }));
  await openRun(draft());
  fireEvent.click(screen.getByRole("button", { name: "Recalcular" }));
  expect(screen.getAllByText("Recalculando…").length).toBeGreaterThan(0);
  await act(async () => { finish(); });
  expect(screen.getByText("Recalculada: 1 colaborador cambió. Líquido total Q 3,628.40 (antes Q 3,528.40).")).toBeInTheDocument();
  expect(screen.queryByText("Recalculando…")).not.toBeInTheDocument();
});

test("una anulada ofrece preparar de nuevo la misma fecha", async () => {
  createPayrollRun.mockResolvedValue(draft({ id: 11 }));
  await openRun(draft({ status: "ANULADA", cancellationReason: "Salario equivocado" }));
  expect(screen.getByText("Motivo: Salario equivocado.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Preparar de nuevo" }));
  await submitPassword("Preparar");
  expect(createPayrollRun).toHaveBeenCalledWith({ payGroup: "PLANTA", scheduledDate: PAST }, "clave-de-prueba");
  expect(await screen.findByText(/Planilla #11/)).toBeInTheDocument();
});

test("pagada: ya no se anula ni se cambia; se exporta con la hoja de transferencias", async () => {
  await openRun(draft({ status: "PAGADA", lines: [{ ...cheque, chequeNumber: "00000130/GCF" }, transfer] }));
  const names = buttonNames();
  ["Anular", "Aprobar", "Recalcular", "Fecha de pago", "Registrar pago", "Numerar cheques"]
    .forEach((name) => expect(names).not.toContain(name));
  ["Excel", "Vouchers", "Cheques"].forEach((name) => expect(names).toContain(name));

  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  expect(XLSX.writeFile).toHaveBeenCalledTimes(1);
  const [book, fileName] = XLSX.writeFile.mock.calls[0];
  expect(fileName).toBe(`planilla_planta_${PAST}.xlsx`);
  expect(book.SheetNames).toEqual(["Planilla", "Transferencias"]);
  const transfers = XLSX.utils.sheet_to_json(book.Sheets.Transferencias, { header: 1 });
  expect(transfers[1]).toEqual(["BETO PRUEBA", "SIN CUENTA", 1500]);
  expect(transfers[2]).toEqual(["TOTAL", "", 1500]);
});

test("pulsar un colaborador abre su voucher y Esc lo cierra", async () => {
  await openRun(draft({ lines: [{ ...cheque, opiDiscount: 50 }, transfer] }));
  fireEvent.click(screen.getByRole("row", { name: /Ver voucher de ANA PRUEBA/ }));
  const dialog = await screen.findByRole("dialog", { name: "ANA PRUEBA" });
  expect(within(dialog).getByText("Líquido a recibir")).toBeInTheDocument();
  expect(within(dialog).getByText("Compras de colaborador", { exact: false })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("el filtro de forma de pago y las columnas de detalle cambian la tabla", async () => {
  await openRun(draft());
  expect(screen.queryByRole("columnheader", { name: "IGSS" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /columnas de detalle/ }));
  expect(screen.getByRole("columnheader", { name: "IGSS" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Transferencia" }));
  expect(screen.queryByText("ANA PRUEBA")).not.toBeInTheDocument();
  expect(screen.getByText("BETO PRUEBA")).toBeInTheDocument();
});

test("una planilla de administración se puede ver por administración o por kioscos", async () => {
  await openRun(draft({
    payGroup: "ADMINISTRACION",
    lines: [{ ...cheque, kiosk: false, departmentName: "Contabilidad" }, { ...transfer, kiosk: true, departmentName: "Kiosco Miraflores" }],
  }));
  expect(screen.getByText("1 de administración · 1 de kioscos")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "Kioscos · 1" }));
  expect(screen.queryByText("ANA PRUEBA")).not.toBeInTheDocument();
  expect(screen.getByText("BETO PRUEBA")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "Administración · 1" }));
  expect(screen.getByText("ANA PRUEBA")).toBeInTheDocument();
  expect(screen.queryByText("BETO PRUEBA")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "Todos · 2" }));
  expect(screen.getByText("BETO PRUEBA")).toBeInTheDocument();
});

test("una planilla de planta no muestra la separación de kioscos", async () => {
  await openRun(draft());
  expect(screen.queryByRole("radiogroup", { name: "Sección" })).not.toBeInTheDocument();
});

test("las horas extra suman al devengado y la ausencia se explica en el voucher", async () => {
  await openRun(draft({
    lines: [{ ...cheque, extraPay: 316.67, absenceDays: 3, vacationDays: 2, baseSalary: 1600, daysPaid: 12 }, transfer],
  }));
  // Devengado = sueldo 1,600 + bonificación 125 + extras 316.67
  expect(within(screen.getByText("ANA PRUEBA").closest("tr")).getByText("2,041.67")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /columnas de detalle/ }));
  expect(screen.getByRole("columnheader", { name: "Extras" })).toBeInTheDocument();
  expect(within(screen.getByText("ANA PRUEBA").closest("tr")).getByText("316.67")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("row", { name: /Ver voucher de ANA PRUEBA/ }));
  const dialog = await screen.findByRole("dialog", { name: "ANA PRUEBA" });
  expect(within(dialog).getByText("Horas extra y feriados trabajados")).toBeInTheDocument();
  expect(within(dialog).getByText("3 días menos de sueldo")).toBeInTheDocument();
  expect(within(dialog).getByText("2 días con goce")).toBeInTheDocument();
});
