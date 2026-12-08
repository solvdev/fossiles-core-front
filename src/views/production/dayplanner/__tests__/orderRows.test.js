import { filterItems, searchOrderItems } from "../orderRows";

describe("buscador de productos de «Armar el día»", () => {
  const items = [
    { productionOrderItemId: 1, productCode: "BIL-01", productName: "Billetera clásica", colorName: "Negro" },
    { productionOrderItemId: 2, productCode: "BIL-01", productName: "Billetera clásica", colorName: "Café" },
    { productionOrderItemId: 3, productCode: "CAR-07", productName: "Cartera Navidad", colorName: "Rojo" },
  ];

  it("cada palabra debe estar en código, nombre o color, sin importar tildes", () => {
    expect(filterItems(items, "bil negro").map((i) => i.productionOrderItemId)).toEqual([1]);
    expect(filterItems(items, "cafe").map((i) => i.productionOrderItemId)).toEqual([2]);
    expect(filterItems(items, "clasica")).toHaveLength(2);
    expect(filterItems(items, "")).toHaveLength(3);
  });

  it("busca en todas las órdenes y acepta el código de la OP o el cliente como palabra", () => {
    const orders = [
      { id: 1, code: "OPK-29", customerName: "Kiosco Norte", items: [items[0], items[2]] },
      { id: 2, code: "OPV-88", customerName: "Luis Felipe", items: [items[1]] },
    ];
    expect(searchOrderItems(orders, "bil").matches.map((m) => m.order.code)).toEqual(["OPK-29", "OPV-88"]);
    expect(searchOrderItems(orders, "opk-29 cartera").matches.map((m) => m.item.productionOrderItemId)).toEqual([3]);
    expect(searchOrderItems(orders, "felipe").total).toBe(1);
    expect(searchOrderItems(orders, "bil", 1)).toMatchObject({ total: 2 });
    expect(searchOrderItems(orders, "bil", 1).matches).toHaveLength(1);
  });
});
