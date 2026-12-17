import { readLegacyOrders } from "../legacyOrders";

const ROW = (id, product, estado = "1") =>
  `"${id}","2026-01-10","09:30:15","${estado}","Ana","Paz","a@x.gt","55553333","CF","Guatemala","Zona 1, casa ""azul""","Tocar\ntimbre","1","375.00","30.00","0.00","405.00","A1","T1","98","${product}","Café","UNICA","1","400","375"`;

describe("readLegacyOrders", () => {
  test("junta los productos de un pedido y omite los no pagados, sin encabezado", () => {
    const orders = readLegacyOrders([ROW(812, "Bolso"), ROW(812, "Cincho"), ROW(813, "Otro", "0")].join("\r\n"));
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ orderNumber: "812", date: "2026-01-10T09:30:15", customerName: "Ana Paz", address: 'Zona 1, casa "azul", Guatemala', total: 405 });
    expect(orders[0].items.map((i) => i.name)).toEqual(["Bolso", "Cincho"]);
  });

  test("rechaza un archivo con números de tarjeta", () => {
    expect(() => readLegacyOrders('"orderid","fecha","nombre","total","productname","ccnumber"\n"1","2026-01-01","A","1","B","4"')).toThrow("números de tarjeta");
  });
});
