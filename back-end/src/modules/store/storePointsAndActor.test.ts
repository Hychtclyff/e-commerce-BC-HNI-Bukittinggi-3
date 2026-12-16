// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, beforeAll, beforeEach, mock } from 'bun:test';

const mockState = {
  products: [
    {
      id: 'prod-hni-tp',
      sku: 'HNI-01',
      name: 'Madu HNI',
      category: 'Herbal',
      unit: 'Botol',
      stock: 20,
      price: 100000,
      agentPrice: 80000,
      points: 25,
      isActive: true,
      is_separable: false,
      default_breakdown_qty: null,
      is_fraction: false,
      parent_product_id: null,
      allow_agent_price: true,
      reward_points: 0,
      physical_stock: 20,
      point_stock: 20,
    },
    {
      id: 'prod-non-hni',
      sku: 'NON-01',
      name: 'Tas Belanja',
      category: 'Aksesoris',
      unit: 'Pcs',
      stock: 50,
      price: 10000,
      agentPrice: 10000,
      points: 0,
      isActive: true,
      is_separable: false,
      default_breakdown_qty: null,
      is_fraction: false,
      parent_product_id: null,
      allow_agent_price: false,
      reward_points: 0,
      physical_stock: 50,
      point_stock: 50,
    },
  ],
  insertedOrderParams: [] as any[][],
  insertedOrderItemParams: [] as any[][],
  activeSignatures: [
    {
      id: 'sig-owner',
      userId: 'usr-owner-1',
      staffId: 'usr-owner-1',
      signerName: 'Owner BC3',
      signerRole: 'OWNER',
      verificationCode: 'SIG-OWNER-001',
      createdAt: new Date(),
    },
  ],
};

const mockClient = {
  query: async (sql: string, params: any[] = []) => {
    if (sql.includes('INSERT INTO orders.orders')) {
      mockState.insertedOrderParams.push(params);
    } else if (sql.includes('INSERT INTO orders.order_items')) {
      mockState.insertedOrderItemParams.push(params);
    } else if (sql.includes('UPDATE products.products')) {
      return { rows: [{ id: params[1] }], rowCount: 1 };
    }
    return { rows: [] };
  },
  release: () => {},
};

mock.module('../../prisma/db', () => ({
  pool: {
    connect: async () => mockClient,
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('FROM products.products') && sql.includes('WHERE COALESCE("isActive", true) = true')) {
        return { rows: mockState.products };
      }
      if (sql.includes('FROM products.products') && sql.includes('"tpPoints"') && sql.includes('ANY')) {
        const ids = (params[0] || []) as string[];
        return {
          rows: mockState.products
            .filter((p) => ids.includes(p.id))
            .map((p) => ({
              id: p.id,
              sku: p.sku,
              category: 'Herbal',
              tpPoints: p.points,
              allow_agent_price: p.allow_agent_price,
              normalPrice: p.price,
              agentPrice: p.agentPrice ?? p.price,
            })),
        };
      }
      return { rows: [] };
    },
  },
  db: {
    orm: {
      store: {
        Esignature: {
          where: () => ({
            select: () => ({
              orderBy: () => ({
                all: async () => mockState.activeSignatures,
              }),
            }),
          }),
        },
      },
      core_auth: {
        User: {
          where: () => ({
            select: () => ({
              first: async () => ({ fullName: 'Owner BC3' }),
            }),
          }),
        },
      },
    },
  },
}));

let storeService: typeof import('./store.service').storeService;

describe('Store Inventory Points & POS Actor Attribution', () => {
  beforeAll(async () => {
    const mod = await import('./store.service');
    storeService = mod.storeService;
  });
  beforeEach(() => {
    mockState.insertedOrderParams = [];
    mockState.insertedOrderItemParams = [];
  });

  it('preserves 0 tpPoints in getInventory instead of coercing to 10', async () => {
    const inv = await storeService.getInventory();
    const nonHni = inv.find((p) => p.id === 'prod-non-hni');
    const hni = inv.find((p) => p.id === 'prod-hni-tp');

    expect(nonHni?.points).toBe(0);
    expect(hni?.points).toBe(25);
  });

  it('createPosOrder stores unit tpPoints per order_item, computes totalPoints accurately, and records staff actor', async () => {
    const res = await storeService.createPosOrder(
      {
        customerName: 'Budi Customer',
        customerType: 'AGEN',
        paymentMethod: 'CASH',
        items: [
          {
            productId: 'prod-hni-tp',
            productName: 'Madu HNI',
            quantity: 3,
            price: 80000,
            points: 999, // tampered client value should be ignored in favor of DB (25)
          },
          {
            productId: 'prod-non-hni',
            productName: 'Tas Belanja',
            quantity: 2,
            price: 10000,
            points: 10, // allow_agent_price=false -> should be 0
          },
        ],
      },
      { userId: 'usr-owner-1', fullName: 'Owner BC3' }
    );

    // Total points = (25 * 3) + (0 * 2) = 75
    expect(res.totalPoints).toBe(75);
    expect(res.items[0].points).toBe(25); // unit points, NOT 75
    expect(res.items[1].points).toBe(0);
    expect(res.actedByName).toBe('Owner BC3');
    expect(res.actedBySignatureCode).toBe('SIG-OWNER-001');

    // Verify DB order_items received unit tpPoints (25, 0), not multiplied
    expect(mockState.insertedOrderItemParams[0][8]).toBe(25);
    expect(mockState.insertedOrderItemParams[1][8]).toBe(0);

    // Verify DB order received staff actor fields
    const orderParams = mockState.insertedOrderParams[0];
    expect(orderParams[9]).toBe(75); // totalTpPoints
    expect(orderParams[12]).toBe('usr-owner-1'); // acted_by_user_id
    expect(orderParams[13]).toBe('Owner BC3'); // acted_by_name
    expect(orderParams[14]).toBe('SIG-OWNER-001'); // acted_by_signature_code
  });
});
