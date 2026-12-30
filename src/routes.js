/*!
=========================================================
* Paper Dashboard PRO React - v1.3.2
=========================================================
* Product Page: https://www.creative-tim.com/product/paper-dashboard-pro-react
* Copyright 2023 Creative Tim (https://www.creative-tim.com)
* Coded by Creative Tim
=========================================================
*/

import { Navigate } from "react-router-dom";

// Dashboards
import ProductionDashboard from "views/production/ProductionDashboard.js";
import SalesDashboard from "views/sales/SalesDashboard.js";
import ExecutiveDashboard from "views/executive/ExecutiveDashboard.js";

// Seguridad & Usuarios
import UsersList from "views/admin/UsersList.js";
import ConnectedUsers from "views/admin/ConnectedUsers.js";
import RolesList from "views/admin/RolesList.js";
import PermissionsList from "views/admin/PermissionsList.js";
import UserRolesForm from "views/admin/UserRolesForm.js";
import RolePermissionsForm from "views/admin/RolePermissionsForm.js";
import PermissionsOverview from "views/admin/PermissionsOverview.js";
import PermissionsMatrix from "views/admin/PermissionsMatrix.js";

// Organización
import DepartmentsList from "views/organization/DepartmentsList.js";
import CostCentersList from "views/organization/CostCentersList.js";
import OperationalUnitsList from "views/organization/OperationalUnitsList.js";
import EmployeesList from "views/organization/EmployeesList.js";

// Catálogos Base
import UomList from "views/catalogs/UomList.js";
import ProductCategoriesList from "views/catalogs/ProductCategoriesList.js";
import ColorsList from "views/catalogs/ColorsList.js";
import LocationsList from "views/catalogs/LocationsList.js";

// Materiales
import MaterialsList from "views/materials/MaterialsList.js";
import MaterialsInventory from "views/materials/MaterialsInventory.js";
import MaterialsKardex from "views/materials/MaterialsKardex.js";
import MaterialColorsList from "views/materials/MaterialColorsList.js";
import LeatherInventory from "views/materials/LeatherInventory.js";
import ProductCosting from "views/costing/ProductCosting.js";

// Productos
import ProductsList from "views/products/ProductsList.js";
import BomList from "views/products/BomList.js";
import BomItemsList from "views/products/BomItemsList.js";
import ProductionTimes from "views/products/ProductionTimes.js";
import ProductPrices from "views/products/ProductPrices.js";

// Producción
import ProductionOrdersList from "views/production/ProductionOrdersList.js";
import SalesHistoryOrder from "views/production/SalesHistoryOrder.js";
import DailyProductionPlan from "views/production/DailyProductionPlan.js";
import TasksByTable from "views/production/TasksByTable.js";
import DeskHistory from "views/production/deskhistory/DeskHistory.js";
import DayPlanner from "views/production/dayplanner/DayPlanner.js";
import ProductionPhaseTrays from "views/production/ProductionPhaseTrays.js";
import ProductionTraceability from "views/production/ProductionTraceability.js";
import MaterialsTasksView from "views/production/MaterialsTasksView.js";
import WarehouseView from "views/production/WarehouseView.js";
import CinchosProductionOrdersView from "views/production/CinchosProductionOrdersView.js";

// Inventarios
import InventoryByLocation from "views/inventory/InventoryByLocation.js";
import ProductMovementsAccounting from "views/inventory/ProductMovementsAccounting.js";
import ProductLedgerLab from "views/inventory/ProductLedgerLab.js";
import MaterialInventoryKardex from "views/inventory/MaterialInventoryKardex.js";
import InventoryKardex from "views/inventory/InventoryKardex.js";
import ProductKardexHistorico from "views/inventory/ProductKardexHistorico.js";
import InventoryTransfers from "views/inventory/InventoryTransfers.js";
import InventoryAdjustments from "views/inventory/InventoryAdjustments.js";
import SpecialOutflows from "views/inventory/SpecialOutflows.js";
import CriticalInventory from "views/inventory/CriticalInventory.js";
import InventoryLocationTypes from "views/inventory/InventoryLocationTypes.js";
import PublicMaterialKardexMobile from "views/public/PublicMaterialKardexMobile.js";

// Distribuciones
import ProductDistributions from "views/distribution/ProductDistributions.js";
import ProductDistributionDetail from "views/distribution/ProductDistributionDetail.js";

// Compras
import MaterialRequestsList from "views/purchases/MaterialRequestsList.js";
import MaterialRequestForm from "views/purchases/MaterialRequestForm.js";
import MaterialRequestsReview from "views/purchases/MaterialRequestsReview.js";
import PurchaseOrdersList from "views/purchases/PurchaseOrdersList.js";
import PurchaseOrderDetail from "views/purchases/PurchaseOrderDetail.js";
import MaterialReceipts from "views/purchases/MaterialReceipts.js";
import GastosMenoresPage from "views/purchases/GastosMenoresPage.js";
import AccountingEntries from "views/purchases/AccountingEntries.js";
import StockIntelligenceDashboard from "views/purchases/StockIntelligenceDashboard.js";
import MaterialConsumptionHistory from "views/purchases/MaterialConsumptionHistory.js";

// Distribución
import PrepareShipments from "views/distribution/PrepareShipments.js";
import ShipmentsSearch from "views/distribution/ShipmentsSearch.js";
import DirectSaleShipments from "views/distribution/DirectSaleShipments.js";
import KioskReplenishment from "views/distribution/KioskReplenishment.js";
import AuthorizeShipments from "views/distribution/AuthorizeShipments.js";
import ShipmentsInTransit from "views/distribution/ShipmentsInTransit.js";
import ReceiptConfirmation from "views/distribution/ReceiptConfirmation.js";

// Kioscos
import KioskInventory from "views/kiosks/KioskInventory.js";
import KioskSales from "views/kiosks/KioskSales.js";
import KioskReturns from "views/kiosks/KioskReturns.js";
import KioskLedgerLab from "views/kiosks/KioskLedgerLab.js";
import KioskGoalsAdmin from "views/kiosks/KioskGoalsAdmin.js";
import KioskSupervisorAssignments from "views/kiosks/KioskSupervisorAssignments.js";

// Ventas
import TotalSales from "views/sales/TotalSales.js";
import SalesBySeller from "views/sales/SalesBySeller.js";
import OnlineSales from "views/sales/OnlineSales.js";
import ReconciliationPage from "views/reconciliation/ReconciliationPage.js";
import OnlineSalesLedgerPage from "views/sales/OnlineSalesLedgerPage.js";
import OpvShipmentsPage from "views/sales/OpvShipmentsPage.js";
import Invoicing from "views/sales/Invoicing.js";
import AccountingInvoices from "views/accounting/AccountingInvoices.js";
import AccountingInvoiceForm from "views/accounting/AccountingInvoiceForm.js";
import AccountingInvoiceDetail from "views/accounting/AccountingInvoiceDetail.js";
import KioskMovementsAccounting from "views/accounting/KioskMovementsAccounting.js";
import KioskCountCalendar from "views/accounting/KioskCountCalendar.js";
import EmployeeDiscounts from "views/accounting/EmployeeDiscounts.js";
import SupplierPayables from "views/accounting/SupplierPayables.js";
import SupplierStatement from "views/accounting/SupplierStatement.js";
import SupplierPaymentsList from "views/accounting/SupplierPaymentsList.js";
import PaymentSettings from "views/accounting/PaymentSettings.js";
import KioskRents from "views/accounting/KioskRents.js";
import ManualJournal from "views/accounting/ManualJournal.js";
import PayrollRuns from "views/payroll/PayrollRuns.js";
import EmployeeCharges from "views/payroll/EmployeeCharges.js";
import PayrollIncidents from "views/payroll/PayrollIncidents.js";

// Reportes
import ProductionReports from "views/reports/ProductionReports.js";
import InventoryReports from "views/reports/InventoryReports.js";
import SalesReports from "views/reports/SalesReports.js";
import CostReports from "views/reports/CostReports.js";
import KioskPerformance from "views/reports/KioskPerformance.js";
import KioskSalesByCategoryReport from "views/reports/KioskSalesByCategoryReport.js";
import InvoiceEstablishmentReport from "views/reports/InvoiceEstablishmentReport.js";
import { KIOSK_SALES_BY_CATEGORY_ROLE_NAME_TOKENS } from "config/kioskSalesByCategoryAccess";
import PurchaseReports from "views/reports/PurchaseReports.js";
import PhaseGeneralReports from "views/reports/PhaseGeneralReports.js";
import KioskFinancialsReports from "views/kiosks/finance/KioskFinancialsReports.js";
import WhatsAppCenter from "views/marketing/whatsapp/WhatsAppCenter.js";
import StoreManager from "views/marketing/store/StoreManager.js";
import KioskImportWizard from "views/kiosks/finance/KioskImportWizard.js";

// Configuración General
import CurrenciesList from "views/catalogs/CurrenciesList.js";
import CustomersList from "views/customers/CustomersList.js";
import CustomerAccountsList from "views/customers/CustomerAccountsList.js";
import CustomerAccountStatement from "views/customers/CustomerAccountStatement.js";
import SuppliersList from "views/suppliers/SuppliersList.js";
import Taxes from "views/config/Taxes.js";
import DocumentSeries from "views/config/DocumentSeries.js";
import PrintFormats from "views/config/PrintFormats.js";
import EmailConfig from "views/config/EmailConfig.js";
import NotificationsConfig from "views/config/Notifications.js";
import SystemSettings from "views/config/SystemSettings.js";
import AccountingAccounts from "views/config/AccountingAccounts.js";
import SmartPurchasingConfig from "views/config/SmartPurchasingConfig.js";
import KioskCosts from "views/config/KioskCosts.js";

// Páginas de Autenticación
import Login from "views/pages/Login.js";
import Register from "views/pages/Register.js";
import LockScreen from "views/pages/LockScreen.js";

const routes = [
  // RUTAS DE AUTENTICACIÓN
  {
    path: "/login",
    name: "Login",
    component: <Login />,
    layout: "/auth",
    showInSidebar: false,
  },
  {
    path: "/register",
    name: "Register",
    component: <Register />,
    layout: "/auth",
    showInSidebar: false,
  },
  {
    path: "/lock-screen",
    name: "Lock Screen",
    component: <LockScreen />,
    layout: "/auth",
    showInSidebar: false,
  },
  // RUTAS DEL ADMIN
  // 1. DASHBOARDS
  {
    collapse: true,
    name: "Dashboards",
    icon: "nc-icon nc-chart-bar-32",
    state: "dashboardsCollapse",
    module: "DASHBOARDS",
    views: [
      {
        // Solo administración: el backend deja pasar roles ADMIN, acceso total o este permiso.
        path: "/dashboard-gerencial",
        name: "Gerencial",
        mini: "DG",
        component: <ExecutiveDashboard />,
        layout: "/admin",
        module: "DASHBOARDS",
        permissions: {
          view: "DASHBOARDS.GERENCIAL.VER",
        },
      },
      {
        path: "/dashboard-production",
        name: "Producción",
        mini: "DP",
        component: <ProductionDashboard />,
        layout: "/admin",
        module: "DASHBOARDS",
        permissions: {
          view: "DASHBOARDS.PRODUCCION.VER",
        },
      },
      {
        path: "/dashboard-sales",
        name: "Ventas",
        mini: "DV",
        component: <SalesDashboard />,
        layout: "/admin",
        module: "DASHBOARDS",
        permissions: {
          view: "DASHBOARDS.VENTAS.VER",
        },
      },
    ],
  },
  // 2. SEGURIDAD & USUARIOS
  {
    collapse: true,
    name: "Seguridad & Usuarios",
    icon: "nc-icon nc-key-25",
    state: "securityCollapse",
    views: [
      {
        path: "/users",
        name: "Usuarios",
        mini: "U",
        component: <UsersList />,
        layout: "/admin",
        permissions: {
          view: "SEGURIDAD.USUARIOS.VER",
          create: "SEGURIDAD.USUARIOS.CREAR",
          edit: "SEGURIDAD.USUARIOS.EDITAR",
          delete: "SEGURIDAD.USUARIOS.ELIMINAR",
        },
      },
      {
        path: "/connected-users",
        name: "Usuarios Conectados",
        mini: "UC",
        component: <ConnectedUsers />,
        layout: "/admin",
        permissions: {
          view: "SEGURIDAD.USUARIOS.VER",
        },
      },
      {
        path: "/roles",
        name: "Roles",
        mini: "R",
        component: <RolesList />,
        layout: "/admin",
        permissions: {
          view: "SEGURIDAD.ROLES.VER",
          create: "SEGURIDAD.ROLES.CREAR",
          edit: "SEGURIDAD.ROLES.EDITAR",
          delete: "SEGURIDAD.ROLES.ELIMINAR",
        },
      },
      {
        path: "/permissions",
        name: "Permisos",
        mini: "P",
        component: <PermissionsList />,
        layout: "/admin",
        permissions: {
          view: "SEGURIDAD.PERMISOS.VER",
          create: "SEGURIDAD.PERMISOS.CREAR",
          edit: "SEGURIDAD.PERMISOS.EDITAR",
          delete: "SEGURIDAD.PERMISOS.ELIMINAR",
        },
      },
      {
        path: "/user-roles",
        name: "Asignar Roles",
        mini: "AR",
        component: <UserRolesForm />,
        layout: "/admin",
        permissions: {
          view: "SEGURIDAD.USUARIOS.VER",
          create: "SEGURIDAD.USUARIOS.CREAR",
          edit: "SEGURIDAD.USUARIOS.EDITAR",
          delete: "SEGURIDAD.USUARIOS.ELIMINAR",
        },
      },  
      {
        path: "/role-permissions",
        name: "Asignar Permisos",
        mini: "AP",
        component: <RolePermissionsForm />,
        layout: "/admin",
        permissions: {
          view: "SEGURIDAD.PERMISOS.VER",
          create: "SEGURIDAD.PERMISOS.CREAR",
          edit: "SEGURIDAD.PERMISOS.EDITAR",
          delete: "SEGURIDAD.PERMISOS.ELIMINAR",
        },
      },
      {
        path: "/permissions-overview",
        name: "Vista de Permisos",
        mini: "VP",
        component: <PermissionsOverview />,
        layout: "/admin",
        module: "SEGURIDAD",
        permissions: {
          view: "SEGURIDAD.PERMISOS.VER",
        },
      },
      {
        path: "/permissions-matrix",
        name: "Matriz de Permisos",
        mini: "MP",
        component: <PermissionsMatrix />,
        layout: "/admin",
        module: "SEGURIDAD",
        permissions: {
          view: "SEGURIDAD.PERMISOS.VER",
        },
      },
    ],
  },
  // 3. ORGANIZACIÓN
  {
    collapse: true,
    name: "Organización",
    icon: "nc-icon nc-briefcase-24",
    state: "organizationCollapse",
    module: "ORGANIZACION",
    views: [
      {
        path: "/departments",
        name: "Departamentos",
        mini: "D",
        component: <DepartmentsList />,
        layout: "/admin",
        module: "ORGANIZACION",
        permissions: {
          view: "ORGANIZACION.DEPARTAMENTOS.VER",
          create: "ORGANIZACION.DEPARTAMENTOS.CREAR",
          edit: "ORGANIZACION.DEPARTAMENTOS.EDITAR",
          delete: "ORGANIZACION.DEPARTAMENTOS.ELIMINAR",
        },
      },
      {
        path: "/cost-centers",
        name: "Centros de Costo",
        mini: "CC",
        component: <CostCentersList />,
        layout: "/admin",
        module: "ORGANIZACION",
        permissions: {
          view: "ORGANIZACION.CENTROS_COSTO.VER",
          create: "ORGANIZACION.CENTROS_COSTO.CREAR",
          edit: "ORGANIZACION.CENTROS_COSTO.EDITAR",
          delete: "ORGANIZACION.CENTROS_COSTO.ELIMINAR",
        },
      },
      {
        path: "/operational-units",
        name: "Unidades Operativas",
        mini: "UO",
        component: <OperationalUnitsList />,
        layout: "/admin",
        module: "ORGANIZACION",
        permissions: {
          view: "ORGANIZACION.UNIDADES_OPERATIVAS.VER",
          create: "ORGANIZACION.UNIDADES_OPERATIVAS.CREAR",
          edit: "ORGANIZACION.UNIDADES_OPERATIVAS.EDITAR",
          delete: "ORGANIZACION.UNIDADES_OPERATIVAS.ELIMINAR",
        },
      },
      {
        path: "/employees",
        name: "Empleados",
        mini: "E",
        component: <EmployeesList />,
        layout: "/admin",
        module: "ORGANIZACION",
        permissions: {
          view: "ORGANIZACION.EMPLEADOS.VER",
          create: "ORGANIZACION.EMPLEADOS.CREAR",
          edit: "ORGANIZACION.EMPLEADOS.EDITAR",
          delete: "ORGANIZACION.EMPLEADOS.ELIMINAR",
        },
      },
    ],
  },
  // 4. CATÁLOGOS BASE
  {
    collapse: true,
    name: "Catálogos Base",
    icon: "nc-icon nc-book-bookmark",
    state: "catalogsCollapse",
    module: "CATALOGOS",
    views: [
      {
        path: "/uom",
        name: "Unidades de Medida",
        mini: "UOM",
        component: <UomList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.UNIDADES_MEDIDA.VER",
          create: "CATALOGOS.UNIDADES_MEDIDA.CREAR",
          edit: "CATALOGOS.UNIDADES_MEDIDA.EDITAR",
          delete: "CATALOGOS.UNIDADES_MEDIDA.ELIMINAR",
        },
      },
      {
        path: "/product-categories",
        name: "Categorías de Producto",
        mini: "CP",
        component: <ProductCategoriesList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.CATEGORIAS_PRODUCTO.VER",
          create: "CATALOGOS.CATEGORIAS_PRODUCTO.CREAR",
          edit: "CATALOGOS.CATEGORIAS_PRODUCTO.EDITAR",
          delete: "CATALOGOS.CATEGORIAS_PRODUCTO.ELIMINAR",
        },
      },
      {
        path: "/colors",
        name: "Colores",
        mini: "C",
        component: <ColorsList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.COLORES.VER",
          create: "CATALOGOS.COLORES.CREAR",
          edit: "CATALOGOS.COLORES.EDITAR",
          delete: "CATALOGOS.COLORES.ELIMINAR",
        },
      },
      {
        path: "/kioscos",
        name: "Kioscos",
        mini: "K",
        component: <LocationsList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.KIOSCOS.VER",
          create: "CATALOGOS.KIOSCOS.CREAR",
          edit: "CATALOGOS.KIOSCOS.EDITAR",
          delete: "CATALOGOS.KIOSCOS.ELIMINAR",
        },
      },
      {
        path: "/currencies",
        name: "Monedas",
        mini: "M",
        component: <CurrenciesList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.MONEDAS.VER",
          create: "CATALOGOS.MONEDAS.CREAR",
          edit: "CATALOGOS.MONEDAS.EDITAR",
          delete: "CATALOGOS.MONEDAS.ELIMINAR",
        },
      },
      {
        path: "/customers",
        name: "Clientes",
        mini: "CL",
        component: <CustomersList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.CLIENTES.VER",
          create: "CATALOGOS.CLIENTES.CREAR",
          edit: "CATALOGOS.CLIENTES.EDITAR",
          delete: "CATALOGOS.CLIENTES.ELIMINAR",
        },
      },
      {
        path: "/suppliers",
        name: "Proveedores",
        mini: "PR",
        component: <SuppliersList />,
        layout: "/admin",
        module: "CATALOGOS",
        permissions: {
          view: "CATALOGOS.PROVEEDORES.VER",
          create: "CATALOGOS.PROVEEDORES.CREAR",
          edit: "CATALOGOS.PROVEEDORES.EDITAR",
          delete: "CATALOGOS.PROVEEDORES.ELIMINAR",
        },
      },
    ],
  },
  // 5. MATERIALES
  {
    collapse: true,
    name: "Materiales",
    icon: "nc-icon nc-box-2",
    state: "materialsCollapse",
    module: "MATERIALES",
    views: [
      {
        path: "/materials",
        name: "Materiales",
        mini: "M",
        component: <MaterialsList />,
        layout: "/admin",
        module: "MATERIALES",
        permissions: {
          view: "MATERIALES.MATERIALES.VER",
          create: "MATERIALES.MATERIALES.CREAR",
          edit: "MATERIALES.MATERIALES.EDITAR",
          delete: "MATERIALES.MATERIALES.ELIMINAR",
        },
      },
      {
        path: "/material-colors",
        name: "Colores de Materiales",
        mini: "CM",
        component: <MaterialColorsList />,
        layout: "/admin",
        module: "MATERIALES",
        permissions: {
          view: "MATERIALES.COLORES_MATERIALES.VER",
          create: "MATERIALES.COLORES_MATERIALES.CREAR",
          edit: "MATERIALES.COLORES_MATERIALES.EDITAR",
          delete: "MATERIALES.COLORES_MATERIALES.ELIMINAR",
        },
      },
      {
        path: "/leather-inventory",
        name: "Control de Cuero",
        mini: "CC",
        component: <LeatherInventory />,
        layout: "/admin",
        module: "MATERIALES",
        permissions: {
          view: "MATERIALES.CONTROL_CUERO.VER",
          create: "MATERIALES.CONTROL_CUERO.CREAR",
        },
      },
      {
        path: "/materials-tasks",
        name: "Entrega de Materiales",
        mini: "EM",
        component: <MaterialsTasksView />,
        layout: "/admin",
        module: "MATERIALES",
        permissions: {
          view: "PRODUCCION.VISTA_MATERIALES.VER",
        },
      },
    ],
  },
  // 6. PRODUCTOS
  {
    collapse: true,
    name: "Productos",
    icon: "nc-icon nc-bag-16",
    state: "productsCollapse",
    module: "PRODUCTOS",
    views: [
      {
        path: "/products",
        name: "Productos",
        mini: "P",
        component: <ProductsList />,
        layout: "/admin",
        module: "PRODUCTOS",
        permissions: {
          view: "PRODUCTOS.PRODUCTOS.VER",
          create: "PRODUCTOS.PRODUCTOS.CREAR",
          edit: "PRODUCTOS.PRODUCTOS.EDITAR",
          delete: "PRODUCTOS.PRODUCTOS.ELIMINAR",
        },
      },
      {
        path: "/bom",
        name: "BOM (Bill of Materials)",
        mini: "BOM",
        component: <BomList />,
        layout: "/admin",
        module: "PRODUCTOS",
        permissions: {
          view: "PRODUCTOS.BOM.VER",
          create: "PRODUCTOS.BOM.CREAR",
          edit: "PRODUCTOS.BOM.EDITAR",
          delete: "PRODUCTOS.BOM.ELIMINAR",
        },
      },
      {
        path: "/bom-items",
        name: "BOM Items",
        mini: "BI",
        component: <BomItemsList />,
        layout: "/admin",
        module: "PRODUCTOS",
        permissions: {
          view: "PRODUCTOS.BOM_ITEMS.VER",
          create: "PRODUCTOS.BOM_ITEMS.CREAR",
          edit: "PRODUCTOS.BOM_ITEMS.EDITAR",
          delete: "PRODUCTOS.BOM_ITEMS.ELIMINAR",
        },
      },
      {
        path: "/product-costing",
        name: "Costeo de productos",
        mini: "CP",
        component: <ProductCosting />,
        layout: "/admin",
        module: "PRODUCTOS",
        permissions: {
          view: "COSTOS.PRODUCTOS.VER",
        },
      },
      {
        path: "/production-times",
        name: "Tiempos de Producción",
        mini: "TP",
        component: <ProductionTimes />,
        layout: "/admin",
        module: "PRODUCTOS",
        permissions: {
          view: "PRODUCTOS.TIEMPOS_PRODUCCION.VER",
          create: "PRODUCTOS.TIEMPOS_PRODUCCION.CREAR",
          edit: "PRODUCTOS.TIEMPOS_PRODUCCION.EDITAR",
          delete: "PRODUCTOS.TIEMPOS_PRODUCCION.ELIMINAR",
        },
      },
      {
        path: "/product-prices",
        name: "Precios de Productos",
        mini: "PP",
        component: <ProductPrices />,
        layout: "/admin",
        module: "PRODUCTOS",
        permissions: {
          view: "PRODUCTOS.PRECIOS_PRODUCTOS.VER",
          create: "PRODUCTOS.PRECIOS_PRODUCTOS.CREAR",
          edit: "PRODUCTOS.PRECIOS_PRODUCTOS.EDITAR",
          delete: "PRODUCTOS.PRECIOS_PRODUCTOS.ELIMINAR",
        },
      },
    ],
  },
  // 7. PRODUCCIÓN
  {
    collapse: true,
    name: "Producción",
    icon: "nc-icon nc-spaceship",
    state: "productionCollapse",
    module: "PRODUCCION",
    views: [
      {
        path: "/production-orders",
        name: "Órdenes de Producción",
        mini: "PO",
        component: <ProductionOrdersList />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.ORDENES_PRODUCCION.VER",
          create: "PRODUCCION.ORDENES_PRODUCCION.CREAR",
          edit: "PRODUCCION.ORDENES_PRODUCCION.EDITAR",
          delete: "PRODUCCION.ORDENES_PRODUCCION.ELIMINAR",
        },
      },
      {
        // Sugiere la OPK del mes con el historial subido por Excel; la orden se guarda en Órdenes de Producción.
        path: "/sales-history-order",
        name: "Orden por historial",
        mini: "OH",
        component: <SalesHistoryOrder />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.ORDENES_PRODUCCION.VER",
          create: "PRODUCCION.ORDENES_PRODUCCION.CREAR",
        },
      },
      {
        path: "/daily-production-plan",
        name: "Plan de Producción Diario",
        mini: "PPD",
        component: <DailyProductionPlan />,
        layout: "/admin",
        module: "PRODUCCION",
        showInSidebar: false,
        permissions: {
          view: "PRODUCCION.PLAN_PRODUCCION_DIARIO.VER",
          create: "PRODUCCION.PLAN_PRODUCCION_DIARIO.CREAR",
          edit: "PRODUCCION.PLAN_PRODUCCION_DIARIO.EDITAR",
        },
      },
      {
        path: "/production-phase-trays",
        name: "Bandejas por Fase",
        mini: "BF",
        component: <ProductionPhaseTrays />,
        layout: "/admin",
        module: "PRODUCCION",
        showInSidebar: false,
        permissions: {
          view: "PRODUCCION.ORDENES_PRODUCCION.VER",
        },
      },
      {
        path: "/day-planner",
        name: "Armar el día",
        mini: "AD",
        component: <DayPlanner />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.TAREAS_ESTACION.VER",
        },
      },
      {
        path: "/tasks-by-station",
        name: "Tablero",
        mini: "CP",
        component: <TasksByTable />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.TAREAS_ESTACION.VER",
        },
      },
      {
        path: "/desk-history",
        name: "Historial de mesas",
        mini: "HM",
        component: <DeskHistory />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.TAREAS_ESTACION.VER",
        },
      },
      {
        // El Organizador de Tareas se retiró: Armar el día lo reemplaza. Se conserva la ruta
        // para los marcadores y enlaces viejos.
        path: "/task-organizer",
        name: "Organizador de Tareas",
        mini: "OT",
        component: <Navigate to="/admin/day-planner" replace />,
        layout: "/admin",
        module: "PRODUCCION",
        showInSidebar: false,
        permissions: {
          view: "PRODUCCION.TAREAS_ESTACION.VER",
        },
      },
      {
        path: "/cinchos-production",
        name: "Cinchos en Producción",
        mini: "CC",
        component: <CinchosProductionOrdersView />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.TAREAS_ESTACION.VER",
        },
      },
      {
        path: "/warehouse-view",
        name: "Bodega Prod. Terminado",
        mini: "BPT",
        component: <WarehouseView />,
        layout: "/admin",
        module: "PRODUCCION",
        permissions: {
          view: "PRODUCCION.BODEGA_PRODUCTO_TERMINADO.VER",
          create: "PRODUCCION.BODEGA_PRODUCTO_TERMINADO.DESPACHAR",
        },
      },
      {
        path: "/production-traceability",
        name: "Trazabilidad por OP",
        mini: "TOP",
        component: <ProductionTraceability />,
        layout: "/admin",
        module: "PRODUCCION",
        showInSidebar: false,
        permissions: {
          view: "PRODUCCION.ORDENES_PRODUCCION.VER",
        },
      },
    ],
  },
  // 9. INVENTARIOS
  {
    collapse: true,
    name: "Inventarios",
    icon: "nc-icon nc-box",
    state: "inventoryCollapse",
    module: "INVENTARIOS",
    views: [
      {
        path: "/inventory-materials",
        name: "Inventario Materiales",
        mini: "IM",
        component: <InventoryByLocation />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.MATERIALES.VER",
        },
      },
      {
        path: "/product-inventory-by-location",
        name: "Inventario Productos",
        mini: "IP",
        component: <ProductMovementsAccounting />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.PRODUCTOS.VER",
        },
      },
      {
        path: "/product-ledger-lab",
        name: "Product Ledger Lab",
        mini: "PL",
        component: <ProductLedgerLab />,
        layout: "/admin",
        module: "INVENTARIOS",
        showInSidebar: false,
      },
      {
        path: "/material-inventory-kardex",
        name: "Kardex Materiales",
        mini: "KM",
        component: <MaterialInventoryKardex />,
        layout: "/admin",
        module: "INVENTARIOS",
        showInSidebar: false,
        permissions: {
          view: "INVENTARIOS.KARDEX_MATERIALES.VER",
        },
      },
      {
        path: "/materials-kardex",
        name: "Escaneo Kardex",
        mini: "EK",
        component: <PublicMaterialKardexMobile />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.KARDEX_MATERIALES.VER",
        },
      },
      {
        path: "/inventory-kardex",
        name: "Kardex Productos",
        mini: "KP",
        component: <InventoryKardex />,
        layout: "/admin",
        module: "INVENTARIOS",
        showInSidebar: false,
        permissions: {
          view: "INVENTARIOS.KARDEX_PRODUCTOS.VER",
        },
      },
      {
        path: "/inventory-kardex-historico",
        name: "Kardex histórico PT",
        mini: "KH",
        component: <ProductKardexHistorico />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.KARDEX_PRODUCTOS.VER",
        },
      },
      {
        path: "/inventory-transfers",
        name: "Transferencias",
        mini: "T",
        component: <InventoryTransfers />,
        layout: "/admin",
        module: "INVENTARIOS",
        showInSidebar: false,
        permissions: {
          view: "INVENTARIOS.TRANSFERENCIAS.VER",
          create: "INVENTARIOS.TRANSFERENCIAS.CREAR",
        },
      },
      {
        path: "/inventory-adjustments",
        name: "Ajustes de Inventario",
        mini: "AI",
        component: <InventoryAdjustments />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          // Permisos para sincronización (se usa el primero si hay múltiples)
          view: "INVENTARIOS.AJUSTES_MATERIALES.VER",
          create: "INVENTARIOS.AJUSTES_MATERIALES.CREAR",
          edit: "INVENTARIOS.AJUSTES_MATERIALES.EDITAR",
          // Permisos específicos para el componente (puede tener ambos)
          materialsView: "INVENTARIOS.AJUSTES_MATERIALES.VER",
          materialsCreate: "INVENTARIOS.AJUSTES_MATERIALES.CREAR",
          materialsEdit: "INVENTARIOS.AJUSTES_MATERIALES.EDITAR",
          productsView: "INVENTARIOS.AJUSTES_PRODUCTOS.VER",
          productsCreate: "INVENTARIOS.AJUSTES_PRODUCTOS.CREAR",
          productsEdit: "INVENTARIOS.AJUSTES_PRODUCTOS.EDITAR",
        },
      },
      {
        // Producto que sale de Bodega PT o Devoluciones sin ser envío ni venta (gerencia, regalo, muestra, fotos).
        path: "/special-outflows",
        name: "Salidas Especiales",
        mini: "SE",
        component: <SpecialOutflows />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.SALIDAS_ESPECIALES.VER",
          create: "INVENTARIOS.SALIDAS_ESPECIALES.CREAR",
        },
      },
      {
        path: "/inventory-location-types",
        name: "Tipos Ubicación",
        mini: "TU",
        component: <InventoryLocationTypes />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.TIPOS_UBICACION.VER",
          create: "INVENTARIOS.TIPOS_UBICACION.CREAR",
          edit: "INVENTARIOS.TIPOS_UBICACION.EDITAR",
          delete: "INVENTARIOS.TIPOS_UBICACION.ELIMINAR",
        },
      },
      {
        path: "/critical-inventory",
        name: "Inventario Crítico",
        mini: "IC",
        component: <CriticalInventory />,
        layout: "/admin",
        module: "INVENTARIOS",
        permissions: {
          view: "INVENTARIOS.INVENTARIO_CRITICO.VER",
        },
      },
    ],
  },
  // 10. COMPRAS
  {
    collapse: true,
    name: "Compras",
    icon: "nc-icon nc-cart-simple",
    state: "purchasesCollapse",
    module: "COMPRAS",
    views: [
      {
        path: "/material-requests",
        name: "Mis Solicitudes",
        mini: "MS",
        component: <MaterialRequestsList />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.SOLICITUDES.VER",
          create: "COMPRAS.SOLICITUDES.CREAR",
          edit: "COMPRAS.SOLICITUDES.EDITAR",
          delete: "COMPRAS.SOLICITUDES.ELIMINAR",
        },
      },
      {
        path: "/material-requests-review",
        name: "Revisar Solicitudes",
        mini: "RS",
        component: <MaterialRequestsReview />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.SOLICITUDES.VER",
          approve: "COMPRAS.SOLICITUDES.APROBAR",
        },
      },
      {
        path: "/purchase-orders",
        name: "Órdenes de Compra",
        mini: "OC",
        component: <PurchaseOrdersList />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.ORDENES.VER",
          create: "COMPRAS.ORDENES.CREAR",
          approve: "COMPRAS.ORDENES.APROBAR",
        },
      },
      {
        path: "/material-receipts",
        name: "Recepción de Materiales",
        mini: "RM",
        component: <MaterialReceipts />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.RECEPCION_MATERIALES.VER",
          create: "COMPRAS.RECEPCION_MATERIALES.CREAR",
        },
      },
      {
        path: "/minor-expenses",
        name: "Gastos Menores y Mensajería",
        mini: "GM",
        component: <GastosMenoresPage />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.GASTOS_MENORES.VER",
          create: "COMPRAS.GASTOS_MENORES.CREAR",
          edit: "COMPRAS.GASTOS_MENORES.EDITAR",
        },
      },
      {
        path: "/accounting-entries",
        name: "Asientos Contables",
        mini: "AC",
        component: <AccountingEntries />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.ASIENTOS_CONTABLES.VER",
          create: "COMPRAS.ASIENTOS_CONTABLES.CREAR",
        },
      },
      {
        path: "/stock-intelligence",
        name: "Inteligencia de Stock",
        mini: "IS",
        component: <StockIntelligenceDashboard />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.INTELIGENCIA_STOCK.VER",
        },
      },
      {
        path: "/consumption-history",
        name: "Historial de Consumo",
        mini: "HC",
        component: <MaterialConsumptionHistory />,
        layout: "/admin",
        module: "COMPRAS",
        permissions: {
          view: "COMPRAS.HISTORIAL_CONSUMO.VER",
        },
      },
    ],
  },
  // 11. DISTRIBUCIÓN
  {
    collapse: true,
    name: "Distribución",
    icon: "nc-icon nc-delivery-fast",
    state: "distributionCollapse",
    module: "DISTRIBUCION",
    views: [
      {
        path: "/product-distributions",
        name: "Distribuciones",
        mini: "D",
        component: <ProductDistributions />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.DISTRIBUCIONES.VER",
          create: "DISTRIBUCION.DISTRIBUCIONES.CREAR",
          edit: "DISTRIBUCION.DISTRIBUCIONES.EDITAR",
        },
      },
      {
        // Consulta de todos los envíos por procedencia (imprimir / Excel). Mismo permiso que Preparar Envíos;
        // el backend limita a una encargada a sus kioscos.
        path: "/shipments-search",
        name: "Envíos",
        mini: "EN",
        component: <ShipmentsSearch />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.PREPARAR_ENVIOS.VER",
        },
      },
      {
        // Envío directo a clientes de Luis Felipe desde stock (sin OP): descarga bodega y carga CxC al enviar.
        path: "/direct-sale-shipments",
        name: "Envío directo LF",
        mini: "ED",
        component: <DirectSaleShipments />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.PREPARAR_ENVIOS.VER",
        },
      },
      {
        path: "/product-distributions/new",
        name: "Nueva Distribución",
        mini: "ND",
        component: <ProductDistributionDetail />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.DISTRIBUCIONES.VER",
          create: "DISTRIBUCION.DISTRIBUCIONES.CREAR",
        },
      },
      {
        path: "/product-distributions/:id",
        name: "Detalle Distribución",
        mini: "DD",
        component: <ProductDistributionDetail />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.DISTRIBUCIONES.VER",
          edit: "DISTRIBUCION.DISTRIBUCIONES.EDITAR",
        },
      },
      {
        path: "/prepare-shipments",
        name: "Preparar Envíos",
        mini: "PE",
        component: <PrepareShipments />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.PREPARAR_ENVIOS.VER",
          create: "DISTRIBUCION.PREPARAR_ENVIOS.CREAR",
        },
      },
      {
        // Crea envíos directos a kiosko: mismos permisos que Preparar Envíos.
        path: "/kiosk-replenishment",
        name: "Reposición de Kioscos",
        mini: "RK",
        component: <KioskReplenishment />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.PREPARAR_ENVIOS.VER",
          create: "DISTRIBUCION.PREPARAR_ENVIOS.CREAR",
        },
      },
      {
        path: "/authorize-shipments",
        name: "Solicitudes envío interno",
        mini: "AE",
        component: <AuthorizeShipments />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.AUTORIZAR_ENVIOS.VER",
          create: "DISTRIBUCION.AUTORIZAR_ENVIOS.CREAR",
        },
      },
      {
        path: "/shipments-in-transit",
        name: "Envíos en Tránsito",
        mini: "ET",
        component: <ShipmentsInTransit />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.ENVIOS_TRANSITO.VER",
        },
      },
      {
        path: "/receipt-confirmation",
        name: "Confirmación de Recepción",
        mini: "CR",
        component: <ReceiptConfirmation />,
        layout: "/admin",
        module: "DISTRIBUCION",
        permissions: {
          view: "DISTRIBUCION.CONFIRMACION_RECEPCION.VER",
          create: "DISTRIBUCION.CONFIRMACION_RECEPCION.CREAR",
        },
      },
    ],
  },
  // 12. KIOSCOS
  {
    collapse: true,
    name: "Kioscos",
    icon: "nc-icon nc-shop",
    state: "kiosksCollapse",
    module: "KIOSCOS",
    views: [
      {
        path: "/kiosk-inventory",
        name: "Inventario del Kiosko",
        mini: "IK",
        component: <KioskInventory />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.INVENTARIO_KIOSKO.VER",
        },
      },
      {
        path: "/kiosk-ledger-lab",
        name: "Kiosk Ledger Lab",
        mini: "LL",
        component: <KioskLedgerLab />,
        layout: "/admin",
        module: "KIOSCOS",
        showInSidebar: false,
      },
      {
        path: "/kiosk-sales",
        name: "Ventas del Kiosko",
        mini: "VK",
        component: <KioskSales />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.VENTAS_KIOSKO.VER",
          create: "KIOSCOS.VENTAS_KIOSKO.CREAR",
        },
      },
      {
        path: "/kiosk-returns",
        name: "Devoluciones y Cambios",
        mini: "DR",
        component: <KioskReturns />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.DEVOLUCIONES_REINTEGROS.VER",
          create: "KIOSCOS.DEVOLUCIONES_REINTEGROS.CREAR",
        },
      },
      {
        path: "/kiosk-goals",
        name: "Metas de Kioskos",
        mini: "MK",
        component: <KioskGoalsAdmin />,
        layout: "/admin",
        module: "KIOSCOS",
        // Solo quienes pueden EDITAR (admin/supervisora) llegan a esta pantalla de
        // configuración; la encargada solo ve su meta de forma read-only en "Resumen"
        // (KIOSCOS.METAS_KIOSKO.VER, usado ahí, no habilita esta pantalla).
        permissions: {
          view: "KIOSCOS.METAS_KIOSKO.EDITAR",
          edit: "KIOSCOS.METAS_KIOSKO.EDITAR",
        },
      },
      {
        path: "/kiosk-supervisor-assignments",
        name: "Supervisoras y Kioskos",
        mini: "SK",
        component: <KioskSupervisorAssignments />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.SUPERVISION_KIOSKO.VER",
          edit: "KIOSCOS.SUPERVISION_KIOSKO.EDITAR",
        },
      },
    ],
  },
  // 13. VENTAS
  {
    collapse: true,
    name: "Ventas",
    icon: "nc-icon nc-cart-simple",
    state: "salesCollapse",
    module: "VENTAS",
    views: [
      {
        path: "/total-sales",
        name: "Ventas Totales",
        mini: "VT",
        component: <TotalSales />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.VENTAS_TOTALES.VER",
        },
      },
      {
        path: "/sales-by-seller",
        name: "Ventas por Vendedor",
        mini: "VV",
        component: <SalesBySeller />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.VENTAS_VENDEDOR.VER",
        },
      },
      {
        path: "/online-sales",
        name: "Ventas Online",
        mini: "VO",
        component: <OnlineSales />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.VENTAS_ONLINE.VER",
          create: "VENTAS.VENTAS_ONLINE.CREAR",
          edit: "VENTAS.VENTAS_ONLINE.EDITAR",
          delete: "VENTAS.VENTAS_ONLINE.ELIMINAR",
        },
      },
      {
        path: "/online-sales-ledger",
        name: "Libro ventas en línea",
        mini: "LV",
        component: <OnlineSalesLedgerPage />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.CONCILIACION.VER",
        },
      },
      {
        path: "/online-reconciliation",
        name: "Conciliación en línea",
        mini: "CL",
        component: <ReconciliationPage />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.CONCILIACION.VER",
        },
      },
      {
        path: "/opv-shipments",
        name: "Envíos OPV",
        mini: "OP",
        component: <OpvShipmentsPage />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.VENTAS_TOTALES.VER",
        },
      },
      {
        path: "/invoicing",
        name: "Facturación / Recibos",
        mini: "F",
        component: <Invoicing />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "CONTABILIDAD.FACTURAS.VER",
          create: "CONTABILIDAD.FACTURAS.CREAR",
        },
      },
      {
        path: "/customer-accounts",
        name: "Cuentas por cobrar LF",
        mini: "CxC",
        component: <CustomerAccountsList />,
        layout: "/admin",
        module: "VENTAS",
        permissions: {
          view: "VENTAS.CUENTAS_COBRAR.VER",
          create: "VENTAS.CUENTAS_COBRAR.CREAR",
          edit: "VENTAS.CUENTAS_COBRAR.ANULAR",
        },
      },
      {
        path: "/customer-accounts/:customerId",
        name: "Estado de cuenta",
        mini: "EC",
        component: <CustomerAccountStatement />,
        layout: "/admin",
        module: "VENTAS",
        showInSidebar: false,
        permissions: {
          view: "VENTAS.CUENTAS_COBRAR.VER",
          create: "VENTAS.CUENTAS_COBRAR.CREAR",
          edit: "VENTAS.CUENTAS_COBRAR.ANULAR",
        },
      },
    ],
  },
  // 12. CONTABILIDAD
  {
    collapse: true,
    name: "Contabilidad",
    icon: "nc-icon nc-money-coins",
    state: "accountingCollapse",
    module: "CONTABILIDAD",
    views: [
      {
        path: "/accounting/invoices",
        name: "Facturas FEL",
        mini: "FF",
        component: <AccountingInvoices />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.FACTURAS.VER",
          create: "CONTABILIDAD.FACTURAS.CREAR",
          edit: "CONTABILIDAD.FACTURAS.CERTIFICAR",
          delete: "CONTABILIDAD.FACTURAS.ANULAR",
        },
      },
      {
        path: "/accounting/invoices/new",
        name: "Nueva factura FEL",
        mini: "NF",
        component: <AccountingInvoiceForm />,
        layout: "/admin",
        module: "CONTABILIDAD",
        showInSidebar: false,
        permissions: {
          view: "CONTABILIDAD.FACTURAS.CREAR",
          create: "CONTABILIDAD.FACTURAS.CREAR",
          edit: "CONTABILIDAD.FACTURAS.CERTIFICAR",
        },
      },
      {
        path: "/accounting/invoices/:id",
        name: "Detalle factura FEL",
        mini: "DF",
        component: <AccountingInvoiceDetail />,
        layout: "/admin",
        module: "CONTABILIDAD",
        showInSidebar: false,
        permissions: {
          view: "CONTABILIDAD.FACTURAS.VER",
          edit: "CONTABILIDAD.FACTURAS.CERTIFICAR",
        },
      },
      {
        path: "/kiosk-movements-accounting",
        name: "Movimientos Kioscos",
        mini: "MK",
        component: <KioskMovementsAccounting />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.FACTURAS.VER",
          create: "CONTABILIDAD.FACTURAS.CREAR",
          edit: "CONTABILIDAD.FACTURAS.CERTIFICAR",
        },
      },
      {
        path: "/accounting/count-calendar",
        name: "Calendario",
        mini: "CA",
        component: <KioskCountCalendar />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.CALENDARIO.VER",
          edit: "CONTABILIDAD.CALENDARIO.GENERAR",
        },
      },
      {
        path: "/accounting/discounts",
        name: "Descuentos",
        mini: "DE",
        component: <EmployeeDiscounts />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.DESCUENTOS.VER",
          edit: "CONTABILIDAD.DESCUENTOS.EDITAR",
        },
      },
      {
        path: "/accounting/payables",
        name: "Cuentas por pagar",
        mini: "CP",
        component: <SupplierPayables />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.PAGOS_PROVEEDORES.VER",
          edit: "CONTABILIDAD.PAGOS_PROVEEDORES.PAGAR",
        },
      },
      {
        // Misma pantalla que Catálogos > Proveedores, para que el contador cree y corrija proveedores sin salir de Contabilidad.
        path: "/accounting/suppliers",
        name: "Proveedores",
        mini: "PR",
        component: <SuppliersList />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.PROVEEDORES.VER",
          create: "CONTABILIDAD.PROVEEDORES.EDITAR",
          edit: "CONTABILIDAD.PROVEEDORES.EDITAR",
        },
      },
      {
        path: "/accounting/supplier-statement",
        name: "Estado de cuenta proveedores",
        mini: "EC",
        component: <SupplierStatement />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.PAGOS_PROVEEDORES.VER",
          edit: "CONTABILIDAD.PAGOS_PROVEEDORES.PAGAR",
        },
      },
      {
        path: "/accounting/supplier-payments",
        name: "Pagos a proveedores",
        mini: "PP",
        component: <SupplierPaymentsList />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.PAGOS_PROVEEDORES.VER",
          edit: "CONTABILIDAD.PAGOS_PROVEEDORES.PAGAR",
        },
      },
      {
        path: "/accounting/payment-settings",
        name: "Bancos y formas de pago",
        mini: "BF",
        component: <PaymentSettings />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.PAGOS_PROVEEDORES.CONFIGURAR",
          edit: "CONTABILIDAD.PAGOS_PROVEEDORES.CONFIGURAR",
        },
      },
      {
        path: "/accounting/journal-entries",
        name: "Partidas contables",
        mini: "PC",
        component: <ManualJournal />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.PARTIDAS.VER",
          create: "CONTABILIDAD.PARTIDAS.CREAR",
          edit: "CONTABILIDAD.PARTIDAS.CREAR",
          delete: "CONTABILIDAD.PARTIDAS.ANULAR",
        },
      },
      {
        path: "/accounting/rents",
        name: "Rentas",
        mini: "RE",
        component: <KioskRents />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.RENTAS.VER",
          edit: "CONTABILIDAD.RENTAS.EDITAR",
        },
      },
      {
        path: "/authorize-shipments",
        name: "Autorizar envíos internos",
        mini: "AE",
        component: <AuthorizeShipments />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "CONTABILIDAD.ENVIOS.VER",
          edit: "CONTABILIDAD.ENVIOS.APROBAR",
        },
      },
      {
        path: "/payroll",
        name: "Planilla",
        mini: "PL",
        component: <PayrollRuns />,
        layout: "/admin",
        module: "CONTABILIDAD",
        payrollRuns: true,
        permissions: {
          view: "PLANILLA.CORRIDAS.VER",
          create: "PLANILLA.CORRIDAS.CREAR",
          approve: "PLANILLA.CORRIDAS.APROBAR",
        },
      },
      {
        path: "/payroll/charges",
        name: "Cargos a colaboradores",
        mini: "CC",
        component: <EmployeeCharges />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          view: "PLANILLA.CARGOS.VER",
          create: "PLANILLA.CARGOS.CREAR",
          edit: "PLANILLA.CARGOS.EDITAR",
        },
      },
      {
        // Supervisoras de kiosco, jefe de producción y Contabilidad registran las novedades de su sección.
        path: "/payroll/incidents",
        name: "Novedades de personal",
        mini: "NP",
        component: <PayrollIncidents />,
        layout: "/admin",
        module: "CONTABILIDAD",
        permissions: {
          plant: "PLANILLA.NOVEDADES.PLANTA",
          kiosks: "PLANILLA.NOVEDADES.KIOSCOS",
          administration: "PLANILLA.NOVEDADES.ADMINISTRACION",
        },
      },
    ],
  },
  // 13. REPORTES
  {
    collapse: true,
    name: "Reportes",
    icon: "nc-icon nc-paper",
    state: "reportsCollapse",
    module: "REPORTES",
    views: [
      {
        path: "/production-reports",
        name: "Producción",
        mini: "RP",
        component: <ProductionReports />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.PRODUCCION.VER",
        },
      },
      {
        path: "/inventory-reports",
        name: "Inventarios",
        mini: "RI",
        component: <InventoryReports />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.INVENTARIOS.VER",
        },
      },
      {
        path: "/sales-reports",
        name: "Ventas",
        mini: "RV",
        component: <SalesReports />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.VENTAS.VER",
        },
      },
      {
        path: "/cost-reports",
        name: "Costos",
        mini: "RC",
        component: <CostReports />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.COSTOS.VER",
        },
      },
      {
        path: "/kiosk-performance",
        name: "Ventas y stock del Kiosko",
        mini: "VK",
        component: <KioskPerformance />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.DESEMPENO_KIOSCOS.VER",
        },
      },
      {
        path: "/kiosk-sales-by-category",
        name: "Ventas de kioscos",
        mini: "VS",
        component: <KioskSalesByCategoryReport />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.VENTAS.VER",
        },
        roleNameIncludes: KIOSK_SALES_BY_CATEGORY_ROLE_NAME_TOKENS,
      },
      {
        path: "/invoice-establishment-report",
        name: "Facturas por establecimiento",
        mini: "FE",
        component: <InvoiceEstablishmentReport />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.VENTAS.VER",
        },
      },
      {
        path: "/purchase-reports",
        name: "Compras",
        mini: "RC",
        component: <PurchaseReports />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.COMPRAS.VER",
        },
      },
      {
        path: "/phase-general-reports",
        name: "Reportes por Fase",
        mini: "RF",
        component: <PhaseGeneralReports />,
        layout: "/admin",
        module: "REPORTES",
        permissions: {
          view: "REPORTES.PRODUCCION.VER",
        },
      },
      {
        path: "/kiosk-financials",
        name: "Finanzas kioscos",
        mini: "FK",
        component: <KioskFinancialsReports />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.FINANZAS.VER",
        },
      },
      {
        path: "/kiosk-financials/import",
        name: "Importar reportes",
        mini: "IR",
        component: <KioskImportWizard />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.FINANZAS.IMPORTAR",
        },
      },
    ],
  },
  // 13b. MARKETING (WhatsApp: factura + garantía kioscos, remarketing, campañas y chatbot)
  {
    collapse: true,
    name: "Marketing",
    icon: "nc-icon nc-send",
    state: "marketingCollapse",
    module: "MARKETING",
    views: [
      {
        path: "/whatsapp",
        name: "WhatsApp y Chatbot",
        mini: "WA",
        component: <WhatsAppCenter />,
        layout: "/admin",
        module: "MARKETING",
        permissions: {
          view: "MARKETING.WHATSAPP.VER",
          edit: "MARKETING.WHATSAPP.EDITAR",
        },
      },
      {
        // Mismos permisos que WhatsApp: el bot usa estas mismas fotos.
        path: "/tienda-en-linea",
        name: "Tienda en línea",
        mini: "TL",
        component: <StoreManager />,
        layout: "/admin",
        module: "MARKETING",
        permissions: {
          view: "MARKETING.WHATSAPP.VER",
          edit: "MARKETING.WHATSAPP.EDITAR",
        },
      },
    ],
  },
  // 14. CONFIGURACIÓN GENERAL
  {
    collapse: true,
    name: "Configuración General",
    icon: "nc-icon nc-settings-gear-65",
    state: "configCollapse",
    module: "CONFIGURACION",
    views: [
      {
        path: "/taxes",
        name: "Impuestos",
        mini: "I",
        component: <Taxes />,
        layout: "/admin",
        module: "CONFIGURACION",
        permissions: {
          view: "CONFIGURACION.IMPUESTOS.VER",
          create: "CONFIGURACION.IMPUESTOS.CREAR",
          edit: "CONFIGURACION.IMPUESTOS.EDITAR",
          delete: "CONFIGURACION.IMPUESTOS.ELIMINAR",
        },
      },
      {
        path: "/document-series",
        name: "Series de Documentos",
        mini: "SD",
        component: <DocumentSeries />,
        layout: "/admin",
        module: "CONFIGURACION",
        permissions: {
          view: "CONFIGURACION.SERIES_DOCUMENTOS.VER",
          create: "CONFIGURACION.SERIES_DOCUMENTOS.CREAR",
          edit: "CONFIGURACION.SERIES_DOCUMENTOS.EDITAR",
          delete: "CONFIGURACION.SERIES_DOCUMENTOS.ELIMINAR",
        },
      },
      {
        path: "/print-formats",
        name: "Formatos de Impresión",
        mini: "FI",
        component: <PrintFormats />,
        layout: "/admin",
        module: "CONFIGURACION",
        permissions: {
          view: "CONFIGURACION.FORMATOS_IMPRESION.VER",
          create: "CONFIGURACION.FORMATOS_IMPRESION.CREAR",
          edit: "CONFIGURACION.FORMATOS_IMPRESION.EDITAR",
          delete: "CONFIGURACION.FORMATOS_IMPRESION.ELIMINAR",
        },
      },
      {
        path: "/accounting-accounts",
        name: "Cuentas Contables",
        mini: "CC",
        component: <AccountingAccounts />,
        layout: "/admin",
        module: "CONFIGURACION",
        permissions: {
          view: "CONFIGURACION.CUENTAS_CONTABLES.VER",
          edit: "CONFIGURACION.CUENTAS_CONTABLES.EDITAR",
        },
      },
      {
        path: "/smart-purchasing-config",
        name: "Compras Inteligentes",
        mini: "CI",
        component: <SmartPurchasingConfig />,
        layout: "/admin",
        module: "CONFIGURACION",
        permissions: {
          view: "CONFIGURACION.COMPRAS_INTELIGENTES.VER",
          edit: "CONFIGURACION.COMPRAS_INTELIGENTES.EDITAR",
        },
      },
      {
        path: "/system-settings",
        name: "Configuración del Sistema",
        mini: "CS",
        component: <SystemSettings />,
        layout: "/admin",
        module: "CONFIGURACION",
        permissions: {
          view: "CONFIGURACION.CONFIGURACION_SISTEMA.VER",
          edit: "CONFIGURACION.CONFIGURACION_SISTEMA.EDITAR",
        },
      },
      {
        path: "/kiosk-costs",
        name: "Costos por kiosco",
        mini: "CK",
        component: <KioskCosts />,
        layout: "/admin",
        module: "KIOSCOS",
        permissions: {
          view: "KIOSCOS.FINANZAS.VER",
          edit: "KIOSCOS.FINANZAS.EDITAR",
        },
      },
    ],
  },
];

export default routes;
