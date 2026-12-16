"use client";

import React, { useState, useMemo, useRef } from "react";
import type {
  StoreInventoryItem,
  StoreOrder,
  StoreCustomer,
  StoreAgent,
  StoreVoucher,
  PosOrderPayload,
  PosOrderItemPayload,
} from "../../../types/store.types";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { TijarahSelect } from "@/components/atom/tijarahSelect";
import { TijarahTabs } from "@/components/atom/tijarahTabs";
import { TijarahModal } from "@/components/atom/tijarahModal";
import { OrderStatusBadge } from "../../molecules/OrderStatusBadge";
import { OrderDetailModal } from "../modals/OrderDetailModal";
import { checkoutApi } from "@/modules/checkout/api/checkout.api";
import { formatCurrency, formatDate } from "@/utils/formatters";
import { showToast } from "@/utils/toast";
import { calculateVoucherDiscount } from "@/utils/voucher";
import { getVoucherViolationReason } from "@/utils/voucherEligibility";
import { QRCodeSVG } from "qrcode.react";
import clsx from "clsx";
import {
  Search,
  ScanBarcode,
  Plus,
  Minus,
  Trash2,
  UserCheck,
  Printer,
  PackageCheck,
  CheckCircle2,
  Clock,
  Eye,
  XCircle,
  RefreshCw,
  Ticket,
  Store,
  ArrowRight,
  History,
  Save,
  RotateCcw,
  Calculator,
  QrCode,
  Building2,
  Smartphone,
  Banknote,
  Wallet,
  Copy,
  Check,
  ExternalLink,
  PackageMinus,
} from "lucide-react";
import { QuickStockOutPanel } from "./QuickStockOutPanel";

export interface ICashierPanelProps {
  inventory: StoreInventoryItem[];
  orders: StoreOrder[];
  customers: StoreCustomer[];
  agents: StoreAgent[];
  vouchers: StoreVoucher[];
  isLoading?: boolean;
  onCreatePosOrder: (
    payload: PosOrderPayload,
  ) => Promise<{ order?: StoreOrder } | any>;
  onReadyForPickup: (orderId: string) => Promise<any>;
  onVerifyPickupOrder: (payload: {
    orderId: string;
    notes?: string;
  }) => Promise<any>;
  onOpenReceiptModal: (order: StoreOrder) => void;
  onOpenRejectModal: (order: StoreOrder) => void;
  onRefresh: () => void;
  isCreatingPosOrder?: boolean;
  isReadyingForPickup?: boolean;
  isVerifyingPickup?: boolean;
  initialSubTab?: "pickup" | "stock_out" | "history";
}

interface CartItem {
  product: StoreInventoryItem;
  quantity: number;
}

type PaymentGroupType = "CASH" | "QRIS" | "VA" | "EWALLET" | "B2B_CREDIT";

const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const XENDIT_VA_BANKS = [
  { id: "VA_BSI", code: "BSI", label: "BSI Syariah Virtual Account" },
  { id: "VA_BCA", code: "BCA", label: "BCA Virtual Account" },
  { id: "VA_MANDIRI", code: "MANDIRI", label: "Mandiri Virtual Account" },
  { id: "VA_BRI", code: "BRI", label: "BRI Virtual Account (BRIVA)" },
  { id: "VA_BNI", code: "BNI", label: "BNI Virtual Account" },
  {
    id: "VA_MUAMALAT",
    code: "MUAMALAT",
    label: "Bank Muamalat Virtual Account",
  },
  { id: "VA_PERMATA", code: "PERMATA", label: "Permata Virtual Account" },
  { id: "VA_CIMB", code: "CIMB", label: "CIMB Niaga Virtual Account" },
] as const;

const XENDIT_EWALLETS = [
  { id: "EWALLET_GOPAY", code: "GOPAY", label: "GoPay" },
  { id: "EWALLET_SHOPEEPAY", code: "SHOPEEPAY", label: "ShopeePay" },
  { id: "EWALLET_DANA", code: "DANA", label: "DANA" },
  { id: "EWALLET_OVO", code: "OVO", label: "OVO" },
] as const;

export const CashierPanel: React.FC<ICashierPanelProps> = ({
  inventory,
  orders,
  customers,
  agents,
  vouchers,
  isLoading = false,
  onCreatePosOrder,
  onReadyForPickup,
  onVerifyPickupOrder,
  onOpenReceiptModal,
  onOpenRejectModal,
  onRefresh,
  isCreatingPosOrder = false,
  isReadyingForPickup = false,
  isVerifyingPickup = false,
  initialSubTab = "pickup",
}) => {
  // â”€â”€â”€ Mode Navigasi Kasir â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [activeMode, setActiveMode] = useState<"pickup" | "stock_out" | "history">(
    initialSubTab,
  );

  // â”€â”€â”€ State Header Operasional Stokis â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const currentMonthName = useMemo(
    () => INDONESIAN_MONTHS[new Date().getMonth()] || "November",
    [],
  );
  const [agenStokId] = useState<string>("02862037");
  const [agenStokName] = useState<string>("BC HNI BUKITTINGGI 3");
  const [bulanCalon, setBulanCalon] = useState<string>(currentMonthName);

  // â”€â”€â”€ State Pelanggan & Kategori Harga HNI â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [customerType, setCustomerType] = useState<"AGEN" | "KONSUMEN">("AGEN");
  const [customerIdInput, setCustomerIdInput] = useState<string>("01093705");
  const [customerName, setCustomerName] = useState<string>(
    "NOVI ERNI LINDA NOFITA",
  );
  const [customerPhone, setCustomerPhone] = useState<string>("081267890123");
  const [customerAddress, setCustomerAddress] = useState<string>(
    "BUKITTINGGI SUMATERA BARAT",
  );
  const [isCustomerLookupOpen, setIsCustomerLookupOpen] =
    useState<boolean>(false);
  const [customerLookupQuery, setCustomerLookupQuery] = useState<string>("");

  // â”€â”€â”€ State Input Cepat Daftar Belanja & Katalog â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [entryQty, setEntryQty] = useState<string>("1");
  const [barcodeScanInput, setBarcodeScanInput] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [cart, setCart] = useState<CartItem[]>([]);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);

  // â”€â”€â”€ State Pembayaran (Tunai Kasir + Xendit Gateway + Kasbon B2B) â”€â”€
  const [paymentGroup, setPaymentGroup] = useState<PaymentGroupType>("CASH");
  const [selectedVaMethod, setSelectedVaMethod] = useState<string>("VA_BSI");
  const [selectedEwalletMethod, setSelectedEwalletMethod] =
    useState<string>("EWALLET_GOPAY");
  const [cashReceivedInput, setCashReceivedInput] = useState<string>("");
  const [voucherCodeInput, setVoucherCodeInput] = useState<string>("");
  const [appliedDiscount, setAppliedDiscount] = useState<number>(0);

  // Modal Tagihan Xendit Aktif di Meja Kasir
  const [activeXenditOrder, setActiveXenditOrder] = useState<StoreOrder | null>(
    null,
  );
  const [isCheckingXendit, setIsCheckingXendit] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  // Pencarian Nota Cepat (Re-Print)
  const [invoiceSearchNo, setInvoiceSearchNo] = useState<string>("");
  const [lastSavedOrder, setLastSavedOrder] = useState<StoreOrder | null>(null);

  // â”€â”€â”€ State Task Pickup (Ambil di Toko) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [pickupSearch, setPickupSearch] = useState("");
  const [pickupStatusFilter, setPickupStatusFilter] = useState<
    "ACTIVE" | "NEEDS_PREP" | "READY" | "COMPLETED" | "ALL"
  >("ACTIVE");
  const [selectedOrderForDetail, setSelectedOrderForDetail] =
    useState<StoreOrder | null>(null);
  const [handoverTargetOrder, setHandoverTargetOrder] =
    useState<StoreOrder | null>(null);
  const [handoverVerifyCode, setHandoverVerifyCode] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");

  // â”€â”€â”€ Metode Pembayaran Final yang Dikirim ke Backend/Xendit â”€â”€â”€â”€â”€â”€â”€â”€
  const effectivePaymentMethod = useMemo(() => {
    if (paymentGroup === "CASH") return "CASH";
    if (paymentGroup === "QRIS") return "QRIS";
    if (paymentGroup === "VA") return selectedVaMethod;
    if (paymentGroup === "EWALLET") return selectedEwalletMethod;
    return "B2B_CREDIT";
  }, [paymentGroup, selectedVaMethod, selectedEwalletMethod]);

  const isXenditSelected =
    paymentGroup === "QRIS" ||
    paymentGroup === "VA" ||
    paymentGroup === "EWALLET";

  // â”€â”€â”€ Helper Identifikasi Order Pickup vs Walk-In POS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const isPosWalkInOrder = (o: StoreOrder) =>
    o.orderNumber.startsWith("POS-") ||
    Boolean(o.shippingMethod && /walk-in|pos/i.test(o.shippingMethod));

  const isOnlinePickupOrder = (o: StoreOrder) =>
    !isPosWalkInOrder(o) &&
    (o.fulfillmentType === "PICKUP" ||
      Boolean(o.shippingMethod && /pickup|ambil/i.test(o.shippingMethod)));

  const pickupOrders = useMemo(
    () => orders.filter(isOnlinePickupOrder),
    [orders],
  );

  const pickupStats = useMemo(() => {
    const needsPrep = pickupOrders.filter(
      (o) =>
        o.status === "PENDING" ||
        o.status === "PAID" ||
        o.status === "PROCESSING",
    ).length;
    const readyAtCounter = pickupOrders.filter(
      (o) => o.status === "READY_FOR_PICKUP",
    ).length;
    const completed = pickupOrders.filter(
      (o) => o.status === "COMPLETED",
    ).length;
    return {
      activeTotal: needsPrep + readyAtCounter,
      needsPrep,
      readyAtCounter,
      completed,
      allTotal: pickupOrders.length,
    };
  }, [pickupOrders]);

  const filteredPickupOrders = useMemo(() => {
    return pickupOrders.filter((ord) => {
      if (pickupStatusFilter === "ACTIVE") {
        if (
          ord.status !== "PENDING" &&
          ord.status !== "PAID" &&
          ord.status !== "PROCESSING" &&
          ord.status !== "READY_FOR_PICKUP"
        ) {
          return false;
        }
      } else if (pickupStatusFilter === "NEEDS_PREP") {
        if (
          ord.status !== "PENDING" &&
          ord.status !== "PAID" &&
          ord.status !== "PROCESSING"
        ) {
          return false;
        }
      } else if (pickupStatusFilter === "READY") {
        if (ord.status !== "READY_FOR_PICKUP") return false;
      } else if (pickupStatusFilter === "COMPLETED") {
        if (ord.status !== "COMPLETED") return false;
      }

      if (!pickupSearch.trim()) return true;
      const q = pickupSearch.toLowerCase();
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        (ord.customerPhone && ord.customerPhone.toLowerCase().includes(q))
      );
    });
  }, [pickupOrders, pickupStatusFilter, pickupSearch]);

  const cashierHistoryOrders = useMemo(() => {
    return orders.filter(
      (o) =>
        isPosWalkInOrder(o) ||
        (isOnlinePickupOrder(o) && o.status === "COMPLETED"),
    );
  }, [orders]);

  // â”€â”€â”€ Direktori Member / Pelanggan HNI â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const memberDirectory = useMemo(() => {
    const list: Array<{
      key: string;
      hniId: string;
      name: string;
      phone: string;
      address: string;
      type: "AGEN" | "KONSUMEN";
    }> = [
      {
        key: "DEFAULT-NOVI",
        hniId: "01093705",
        name: "NOVI ERNI LINDA NOFITA",
        phone: "081267890123",
        address: "BUKITTINGGI SUMATERA BARAT",
        type: "AGEN",
      },
    ];

    agents.forEach((ag) => {
      const idCode = ag.hniMemberId || ag.id;
      if (!list.some((m) => m.hniId === idCode)) {
        list.push({
          key: `AG-${ag.id}`,
          hniId: idCode,
          name: ag.name.toUpperCase(),
          phone: ag.phoneNumber || "",
          address: "BUKITTINGGI SUMATERA BARAT",
          type: ag.tier === "DC" || ag.tier === "BC" ? "AGEN" : "KONSUMEN",
        });
      }
    });

    customers.forEach((c) => {
      const idCode = c.hniMemberId || c.id;
      if (!list.some((m) => m.name.toLowerCase() === c.name.toLowerCase())) {
        list.push({
          key: `CUST-${c.id}`,
          hniId: idCode,
          name: c.name.toUpperCase(),
          phone: c.phone || "",
          address: "BUKITTINGGI SUMATERA BARAT",
          type: c.hniMemberId ? "AGEN" : "KONSUMEN",
        });
      }
    });

    return list;
  }, [agents, customers]);

  const filteredMembers = useMemo(() => {
    const q = customerLookupQuery.trim().toLowerCase();
    if (!q) return memberDirectory;
    return memberDirectory.filter(
      (m) =>
        m.hniId.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q),
    );
  }, [memberDirectory, customerLookupQuery]);

  const handleCustomerIdLookup = (rawId: string) => {
    setCustomerIdInput(rawId);
    const q = rawId.trim().toLowerCase();
    if (!q) return;
    const match = memberDirectory.find(
      (m) => m.hniId.toLowerCase() === q || m.name.toLowerCase() === q,
    );
    if (match) {
      setCustomerName(match.name);
      setCustomerPhone(match.phone);
      setCustomerAddress(match.address);
      setCustomerType(match.type);
    }
  };

  // â”€â”€â”€ Harga & Value Point Aktif Berdasarkan Kategori â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const getActiveUnitPrice = (product: StoreInventoryItem) => {
    if (customerType === "KONSUMEN") {
      return product.regularPrice;
    }
    if (product.isFraction && product.allowAgentPrice === false) {
      return product.regularPrice;
    }
    return product.agentPrice || product.regularPrice;
  };

  const getActiveUnitPoints = (product: StoreInventoryItem) => {
    if (product.isFraction) return 0;
    return product.points || 0;
  };

  const selectedEntryProduct = useMemo(
    () => inventory.find((it) => it.id === selectedProductId) || null,
    [inventory, selectedProductId],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    inventory.forEach((item) => {
      if (item.category) set.add(item.category);
    });
    return ["ALL", ...Array.from(set)];
  }, [inventory]);

  const filteredQuickCatalog = useMemo(() => {
    return inventory.filter((it) => {
      if (selectedCategory !== "ALL" && it.category !== selectedCategory)
        return false;
      if (!barcodeScanInput.trim()) return true;
      const q = barcodeScanInput.trim().toLowerCase();
      return (
        it.sku.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        (it.barcode && it.barcode.toLowerCase().includes(q))
      );
    });
  }, [inventory, selectedCategory, barcodeScanInput]);

  // â”€â”€â”€ Operasi Daftar Belanja (Tambah, Hapus, Update Qty) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const addProductWithQty = (product: StoreInventoryItem, qtyToAdd: number) => {
    const availableStock = product.physicalStock ?? product.stock;
    if (availableStock <= 0) {
      showToast.warning(
        "Stok Habis",
        `Stok fisik ${product.name} sedang kosong di gudang.`,
      );
      return;
    }
    const cleanQty = Math.max(1, qtyToAdd);

    setCart((prev) => {
      const existing = prev.find((it) => it.product.id === product.id);
      if (existing) {
        const nextQty = existing.quantity + cleanQty;
        if (nextQty > availableStock) {
          showToast.warning(
            "Batas Stok Gudang",
            `Sisa stok ${product.name} hanya ${availableStock} ${product.unit || "pcs"}.`,
          );
          return prev;
        }
        return prev.map((it) =>
          it.product.id === product.id ? { ...it, quantity: nextQty } : it,
        );
      }
      if (cleanQty > availableStock) {
        showToast.warning(
          "Batas Stok Gudang",
          `Sisa stok ${product.name} hanya ${availableStock} ${product.unit || "pcs"}.`,
        );
        return prev;
      }
      return [...prev, { product, quantity: cleanQty }];
    });
  };

  const handleAddEntryToCart = () => {
    if (!selectedEntryProduct) {
      showToast.warning(
        "Pilih Produk",
        "Pilih produk pada kolom Kode / Nama Produk terlebih dahulu.",
      );
      return;
    }
    const qty = Math.max(1, parseInt(entryQty, 10) || 1);
    addProductWithQty(selectedEntryProduct, qty);
    setEntryQty("1");
  };

  const updateCartQuantity = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((it) => it.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((it) => {
        if (it.product.id !== productId) return it;
        const maxStock = it.product.physicalStock ?? it.product.stock;
        return { ...it, quantity: Math.min(nextQty, Math.max(1, maxStock)) };
      }),
    );
  };

  const handleBarcodeScanSubmit = (
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key !== "Enter" || !barcodeScanInput.trim()) return;
    e.preventDefault();
    const q = barcodeScanInput.trim().toLowerCase();
    const exactMatch = inventory.find(
      (it) =>
        it.sku.toLowerCase() === q ||
        (it.barcode && it.barcode.toLowerCase() === q),
    );
    if (exactMatch) {
      addProductWithQty(exactMatch, 1);
      setBarcodeScanInput("");
      return;
    }
    if (filteredQuickCatalog.length === 1) {
      addProductWithQty(filteredQuickCatalog[0], 1);
      setBarcodeScanInput("");
    }
  };

  // â”€â”€â”€ Perhitungan Subtotal, Value Point, Voucher & Uang Cash â”€â”€â”€â”€â”€â”€â”€â”€
  const activeVouchers = useMemo(
    () => vouchers.filter((v) => v.isActive && v.usedCount < v.quota),
    [vouchers],
  );

  const cartSummary = useMemo(() => {
    const subtotal = cart.reduce(
      (sum, it) => sum + getActiveUnitPrice(it.product) * it.quantity,
      0,
    );
    const totalPoints = cart.reduce(
      (sum, it) => sum + getActiveUnitPoints(it.product) * it.quantity,
      0,
    );
    const totalItems = cart.reduce((sum, it) => sum + it.quantity, 0);
    const discountAmount = Math.min(subtotal, Math.max(0, appliedDiscount));
    const grandTotal = Math.max(0, subtotal - discountAmount);

    const effectiveCash =
      cashReceivedInput.trim() !== ""
        ? Number(cashReceivedInput.replace(/\D/g, "")) || 0
        : grandTotal;
    const changeAmount =
      paymentGroup === "CASH" ? Math.max(0, effectiveCash - grandTotal) : 0;
    const isCashSufficient =
      paymentGroup !== "CASH" || effectiveCash >= grandTotal;

    return {
      subtotal,
      totalPoints,
      totalItems,
      discountAmount,
      grandTotal,
      effectiveCash,
      changeAmount,
      isCashSufficient,
    };
  }, [cart, customerType, appliedDiscount, cashReceivedInput, paymentGroup]);

  const handleApplyVoucher = () => {
    const code = voucherCodeInput.trim().toUpperCase();
    if (!code) {
      showToast.warning(
        "Kode Voucher Kosong",
        "Masukkan kode voucher terlebih dahulu.",
      );
      return;
    }
    const found = activeVouchers.find((v) => v.code.toUpperCase() === code);
    if (!found) {
      showToast.error(
        "Voucher Tidak Valid",
        `Kode voucher "${code}" tidak ditemukan atau kuota habis.`,
      );
      return;
    }
    const violation = getVoucherViolationReason(
      {
        ...found,
        validUntil: found.expiresAt,
      } as any,
      {
        subtotal: cartSummary.subtotal,
        channel: "POS_CASHIER",
        shippingType: "PICKUP",
        paymentMethod: effectivePaymentMethod,
        isAgent: customerType === "AGEN",
        items: cart.map((c) => ({
          productId: c.product.id,
          sku: c.product.sku,
          category: c.product.category,
          qty: c.quantity,
          tpPoints: customerType === "AGEN" ? Number(c.product.points || 0) : 0,
        })),
      },
    );
    if (violation) {
      showToast.warning("Voucher Belum Memenuhi Syarat", violation);
      return;
    }
    const disc = calculateVoucherDiscount(found as any, cartSummary.subtotal, 0);
    setAppliedDiscount(disc);
    showToast.success(
      "Voucher Diterapkan",
      `Potongan diskon ${formatCurrency(disc)} diterapkan.`,
    );
  };

  const handleResetForm = () => {
    setCart([]);
    setSelectedProductId("");
    setEntryQty("1");
    setVoucherCodeInput("");
    setAppliedDiscount(0);
    setCashReceivedInput("");
  };

  // â”€â”€â”€ Proses Simpan Transaksi Kasir (Tunai / Xendit / Kasbon) â”€â”€â”€â”€â”€â”€â”€
  const handleSaveTransaction = async () => {
    if (cart.length === 0) {
      showToast.warning(
        "Daftar Belanja Kosong",
        "Tambahkan minimal 1 produk ke Daftar Belanja.",
      );
      return;
    }
    if (!cartSummary.isCashSufficient) {
      showToast.warning(
        "Nominal Tunai Kurang",
        "Uang tunai yang diterima lebih kecil dari total tagihan.",
      );
      return;
    }
    if (paymentGroup === "B2B_CREDIT" && customerType === "KONSUMEN") {
      showToast.warning(
        "Kasbon Khusus Agen/Stokis",
        "Pilih kategori Agen atau Stokis untuk menggunakan pembayaran Kasbon B2B.",
      );
      return;
    }

    const itemsPayload: PosOrderItemPayload[] = cart.map((it) => ({
      productId: it.product.id,
      sku: it.product.sku,
      productName: it.product.name,
      quantity: it.quantity,
      price: getActiveUnitPrice(it.product),
      points: getActiveUnitPoints(it.product),
    }));

    const notesSummary = [
      `Transaksi Kasir (${agenStokId} - ${agenStokName})`,
      `ID HNI: ${customerIdInput || "-"}`,
      `Domisili: ${customerAddress || "-"}`,
      `Bulan Poin: ${bulanCalon}`,
    ]
      .filter(Boolean)
      .join(" | ");

    const payload: PosOrderPayload = {
      customerName: customerName.trim() || "PELANGGAN HNI",
      customerPhone: customerPhone.trim() || "-",
      customerType,
      hniMemberId: customerIdInput.trim() || undefined,
      paymentMethod: effectivePaymentMethod,
      cashReceived:
        paymentGroup === "CASH"
          ? cartSummary.effectiveCash
          : cartSummary.grandTotal,
      changeAmount: paymentGroup === "CASH" ? cartSummary.changeAmount : 0,
      discountAmount: cartSummary.discountAmount,
      voucherCode: voucherCodeInput.trim() || undefined,
      notes: notesSummary,
      items: itemsPayload,
    };

    const result = await onCreatePosOrder(payload);
    if (result?.order) {
      setLastSavedOrder(result.order);
      setInvoiceSearchNo(result.order.orderNumber);

      if (isXenditSelected) {
        // Buka modal instruksi QRIS / VA / E-Wallet Xendit di layar kasir
        setActiveXenditOrder(result.order);
      } else {
        // Tunai / Kasbon langsung buka modal cetak struk thermal
        onOpenReceiptModal(result.order);
      }
    }
    handleResetForm();
  };

  // â”€â”€â”€ Sinkronisasi & Konfirmasi Pelunasan Xendit di Kasir â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSyncXenditStatus = async () => {
    if (!activeXenditOrder) return;
    try {
      setIsCheckingXendit(true);
      const res = await checkoutApi.syncXenditPayment(activeXenditOrder.id);
      if (
        res?.paymentStatus === "PAID" ||
        res?.status === "PAID" ||
        res?.status === "SETTLED"
      ) {
        showToast.success(
          "Pembayaran Xendit Lunas",
          "Dana telah diterima melalui gateway Xendit.",
        );
        const paidOrder: StoreOrder = {
          ...activeXenditOrder,
          status: "COMPLETED",
          paymentStatus: "PAID",
        };
        setActiveXenditOrder(null);
        onRefresh();
        onOpenReceiptModal(paidOrder);
      } else {
        showToast.info(
          "Menunggu Pelunasan Pelanggan",
          "Tagihan Xendit masih berstatus menunggu pembayaran.",
        );
      }
    } catch {
      showToast.info(
        "Cek Gateway Xendit",
        "Jika pelanggan sudah menyelesaikan pembayaran di aplikasi, klik Konfirmasi Lunas & Cetak Struk.",
      );
    } finally {
      setIsCheckingXendit(false);
    }
  };

  const handleConfirmXenditPaidAtCounter = async () => {
    if (!activeXenditOrder) return;
    await onVerifyPickupOrder({
      orderId: activeXenditOrder.id,
      notes: `Pembayaran Xendit (${activeXenditOrder.paymentMethod}) dikonfirmasi lunas di meja kasir`,
    });
    const completedSnapshot: StoreOrder = {
      ...activeXenditOrder,
      status: "COMPLETED",
      paymentStatus: "PAID",
    };
    setActiveXenditOrder(null);
    onOpenReceiptModal(completedSnapshot);
  };

  const handleReprintInvoice = () => {
    const q = invoiceSearchNo.trim().toLowerCase();
    if (!q) {
      if (lastSavedOrder) {
        onOpenReceiptModal(lastSavedOrder);
        return;
      }
      showToast.warning(
        "Masukkan No. Nota",
        "Ketik nomor nota pada kolom pencarian struk.",
      );
      return;
    }
    const found = orders.find((o) => o.orderNumber.toLowerCase().includes(q));
    if (!found) {
      showToast.error(
        "Nota Tidak Ditemukan",
        `Nomor nota "${invoiceSearchNo}" tidak ditemukan.`,
      );
      return;
    }
    onOpenReceiptModal(found);
  };

  // â”€â”€â”€ Konfirmasi Serah Terima Pickup di Kasir â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleConfirmPickupHandover = async () => {
    if (!handoverTargetOrder) return;
    const notesParts = [
      "Diserahkan langsung di meja kasir BC 3",
      handoverVerifyCode.trim()
        ? `Kode Verifikasi: ${handoverVerifyCode.trim()}`
        : null,
      handoverNotes.trim() || null,
    ].filter(Boolean);

    await onVerifyPickupOrder({
      orderId: handoverTargetOrder.id,
      notes: notesParts.join(" | "),
    });

    const completedOrderSnapshot: StoreOrder = {
      ...handoverTargetOrder,
      status: "COMPLETED",
      paymentStatus:
        handoverTargetOrder.paymentStatus === "UNPAID"
          ? "PAID"
          : handoverTargetOrder.paymentStatus,
    };

    setHandoverTargetOrder(null);
    setHandoverVerifyCode("");
    setHandoverNotes("");
    onOpenReceiptModal(completedOrderSnapshot);
  };

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* 1. Top Workspace Bar */}
      <div className="bg-surface border border-border-subtle rounded-lg px-4 py-3 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary-sage text-white flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-text-primary tracking-tight">
                Kasir Agen Stok &amp; Serah Terima Pickup
              </h2>
              <TijarahBadge tijarahVariant="primary" size="sm">
                {agenStokName} ({agenStokId})
              </TijarahBadge>
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              Input transaksi belanja langsung di gerai (harga Agen HA /
              Konsumen HK + Poin TP) dengan pembayaran Tunai atau Xendit.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TijarahTabs
            selectedKey={activeMode}
            onSelectionChange={(key) =>
              setActiveMode(String(key) as "pickup" | "stock_out" | "history")
            }
            items={[
              {
                id: "pickup",
                label: (
                  <span className="flex items-center gap-1.5">
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>Task Pickup Online</span>
                    {pickupStats.activeTotal > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-status-warning text-white text-[10px] font-bold tabular-nums">
                        {pickupStats.activeTotal}
                      </span>
                    )}
                  </span>
                ),
              },
              {
                id: "stock_out",
                label: (
                  <span className="flex items-center gap-1.5">
                    <PackageMinus className="w-3.5 h-3.5" />
                    <span>Quick Stock-Out</span>
                  </span>
                ),
              },
              {
                id: "history",
                label: (
                  <span className="flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    <span>Riwayat Nota ({cashierHistoryOrders.length})</span>
                  </span>
                ),
              },
            ]}
          />

          <TijarahButton
            type="button"
            tijarahVariant="outline"
            size="sm"
            onClick={onRefresh}
            isDisabled={isLoading}
            className="text-xs font-medium h-8 px-2.5 rounded-md flex items-center gap-1.5"
          >
            <RefreshCw
              className={clsx("w-3.5 h-3.5", isLoading && "animate-spin")}
            />
            <span>Segarkan</span>
          </TijarahButton>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODE 2: TASK PICKUP PESANAN ONLINE (AMBIL DI TOKO)                    */}
      {/* ===================================================================== */}
      {activeMode === "pickup" && (
        <div className="flex flex-col gap-4">
          {/* 1. KPI Strip Task Pickup Kasir */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-surface border border-border-subtle rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-medium text-text-muted block">
                  Perlu Disiapkan Kasir
                </span>
                <span className="text-xl font-bold text-status-warning tabular-nums mt-0.5 block">
                  {pickupStats.needsPrep} Pesanan
                </span>
                <span className="text-[10px] text-text-muted">
                  Siapkan barang di meja kasir
                </span>
              </div>
              <div className="w-9 h-9 rounded-lg bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-surface border border-border-subtle rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-medium text-text-muted block">
                  Siap Diambil Pelanggan
                </span>
                <span className="text-xl font-bold text-primary-sage tabular-nums mt-0.5 block">
                  {pickupStats.readyAtCounter} Pesanan
                </span>
                <span className="text-[10px] text-text-muted">
                  Menunggu kedatangan pembeli di toko
                </span>
              </div>
              <div className="w-9 h-9 rounded-lg bg-[var(--badge-primary-bg)] text-[var(--badge-primary-text)] flex items-center justify-center">
                <PackageCheck className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-surface border border-border-subtle rounded-lg p-3.5 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-medium text-text-muted block">
                  Telah Diserahkan (Selesai)
                </span>
                <span className="text-xl font-bold text-text-primary tabular-nums mt-0.5 block">
                  {pickupStats.completed} Pesanan
                </span>
                <span className="text-[10px] text-text-muted">
                  Terverifikasi oleh kasir toko
                </span>
              </div>
              <div className="w-9 h-9 rounded-lg bg-canvas text-status-success border border-border-subtle flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* 2. Toolbar Filter & Scan Kode Pickup */}
          <TijarahCard
            tijarahVariant="default"
            className="p-3.5 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              {(
                [
                  {
                    id: "ACTIVE",
                    label: `Antrean Aktif (${pickupStats.activeTotal})`,
                  },
                  {
                    id: "NEEDS_PREP",
                    label: `Perlu Disiapkan (${pickupStats.needsPrep})`,
                  },
                  {
                    id: "READY",
                    label: `Siap Diambil (${pickupStats.readyAtCounter})`,
                  },
                  {
                    id: "COMPLETED",
                    label: `Selesai (${pickupStats.completed})`,
                  },
                  { id: "ALL", label: `Semua (${pickupStats.allTotal})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPickupStatusFilter(tab.id)}
                  className={clsx(
                    "px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border",
                    pickupStatusFilter === tab.id
                      ? "bg-primary-sage text-white border-primary-sage font-semibold"
                      : "bg-canvas text-text-muted border-border-subtle hover:text-text-primary",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
              <TijarahInput
                type="text"
                value={pickupSearch}
                onChange={(e) => setPickupSearch(e.target.value)}
                placeholder="Scan QR / Cari No. Pesanan, Nama, No. HP..."
                className="pl-9 pr-3 h-8 text-xs w-full"
              />
            </div>
          </TijarahCard>

          {/* 3. Tabel Antrean Task Pickup Kasir */}
          <TijarahCard
            tijarahVariant="default"
            className="rounded-lg overflow-hidden"
          >
            {filteredPickupOrders.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <PackageCheck className="w-8 h-8 text-primary-sage/60 mx-auto" />
                <p className="text-sm font-bold text-text-primary">
                  Tidak Ada Antrean Pickup pada Filter Ini
                </p>
                <p className="text-xs text-text-muted max-w-md mx-auto">
                  Semua pesanan online dengan metode Ambil di Toko (Pickup)
                  otomatis masuk ke daftar tugas kasir ini, terpisah dari
                  pengiriman ekspedisi ERP.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle bg-canvas text-text-muted uppercase text-[10px] tracking-wider font-semibold">
                      <th className="py-2.5 px-4">No. Pesanan &amp; Waktu</th>
                      <th className="py-2.5 px-4">Pelanggan / Mitra</th>
                      <th className="py-2.5 px-4">Daftar Barang Pickup</th>
                      <th className="py-2.5 px-4">Pembayaran &amp; Total</th>
                      <th className="py-2.5 px-4">Status Pickup</th>
                      <th className="py-2.5 px-4 text-right">Tindakan Kasir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {filteredPickupOrders.map((ord) => {
                      const canMarkReady =
                        ord.status === "PENDING" ||
                        ord.status === "PAID" ||
                        ord.status === "PROCESSING";
                      const canHandover =
                        ord.status === "READY_FOR_PICKUP" ||
                        ord.status === "PAID" ||
                        ord.status === "PROCESSING";

                      return (
                        <tr
                          key={ord.id}
                          className="hover:bg-canvas/50 transition-colors"
                        >
                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <span className="font-mono font-bold text-text-primary block">
                              {ord.orderNumber}
                            </span>
                            <span className="text-[11px] text-text-muted block mt-0.5">
                              {formatDate(ord.createdAt)}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary-sage mt-1">
                              <Store className="w-3 h-3" />
                              <span>Task Pickup Kasir</span>
                            </span>
                          </td>

                          <td className="py-3 px-4 align-top">
                            <span className="font-semibold text-text-primary block">
                              {ord.customerName}
                            </span>
                            <span className="text-[11px] text-text-muted block">
                              {ord.customerPhone || "-"}
                            </span>
                            {ord.customerType && (
                              <TijarahBadge
                                tijarahVariant="secondary"
                                size="sm"
                                className="mt-1"
                              >
                                {ord.customerType}
                              </TijarahBadge>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top max-w-xs">
                            <div className="space-y-0.5">
                              {ord.items.slice(0, 3).map((it, idx) => (
                                <div
                                  key={idx}
                                  className="text-[11px] text-text-primary truncate"
                                >
                                  <span className="font-bold">
                                    {it.quantity}x
                                  </span>{" "}
                                  {it.productName}
                                </div>
                              ))}
                              {ord.items.length > 3 && (
                                <span className="text-[10px] text-text-muted italic">
                                  +{ord.items.length - 3} produk lainnya
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <span className="font-bold text-text-primary tabular-nums block">
                              {formatCurrency(ord.totalAmount)}
                            </span>
                            <span className="text-[10px] text-primary-sage font-semibold block">
                              +{ord.totalPoints || 0} Poin TP
                            </span>
                            <div className="mt-1 flex items-center gap-1">
                              <TijarahBadge
                                tijarahVariant={
                                  ord.paymentStatus === "PAID"
                                    ? "success"
                                    : ord.paymentStatus === "ON_CREDIT"
                                      ? "warning"
                                      : "danger"
                                }
                                size="sm"
                              >
                                {ord.paymentStatus === "PAID"
                                  ? "LUNAS"
                                  : ord.paymentStatus === "ON_CREDIT"
                                    ? "KASBON"
                                    : "BAYAR DI KASIR"}
                              </TijarahBadge>
                              <span className="text-[10px] text-text-muted uppercase font-mono">
                                {ord.paymentMethod}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <OrderStatusBadge status={ord.status} />
                          </td>

                          <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              {canMarkReady && (
                                <TijarahButton
                                  type="button"
                                  tijarahVariant="outline"
                                  size="sm"
                                  isDisabled={isReadyingForPickup}
                                  onClick={() => onReadyForPickup(ord.id)}
                                  className="h-7 px-2.5 text-[11px] font-semibold rounded-md inline-flex items-center gap-1"
                                >
                                  <PackageCheck className="w-3.5 h-3.5 text-primary-sage" />
                                  <span>Siap Diambil</span>
                                </TijarahButton>
                              )}

                              {canHandover && (
                                <TijarahButton
                                  type="button"
                                  tijarahVariant="primary"
                                  size="sm"
                                  isDisabled={isVerifyingPickup}
                                  onClick={() => {
                                    setHandoverTargetOrder(ord);
                                    setHandoverVerifyCode(ord.orderNumber);
                                    setHandoverNotes("");
                                  }}
                                  className="h-7 px-2.5 text-[11px] font-semibold rounded-md inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Serahkan Barang</span>
                                </TijarahButton>
                              )}

                              <TijarahButton
                                type="button"
                                tijarahVariant="ghost"
                                size="sm"
                                onClick={() => onOpenReceiptModal(ord)}
                                className="h-7 px-2 text-[11px] rounded-md"
                                title="Cetak Struk"
                              >
                                <Printer className="w-3.5 h-3.5 text-text-muted" />
                              </TijarahButton>

                              <TijarahButton
                                type="button"
                                tijarahVariant="ghost"
                                size="sm"
                                onClick={() => setSelectedOrderForDetail(ord)}
                                className="h-7 px-2 text-[11px] rounded-md"
                                title="Detail Pesanan"
                              >
                                <Eye className="w-3.5 h-3.5 text-primary-sage" />
                              </TijarahButton>

                              {canMarkReady && (
                                <TijarahButton
                                  type="button"
                                  tijarahVariant="ghost"
                                  size="sm"
                                  onClick={() => onOpenRejectModal(ord)}
                                  className="h-7 px-2 text-[11px] rounded-md text-status-danger"
                                  title="Tolak Pesanan"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </TijarahButton>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </TijarahCard>
        </div>
      )}

      {activeMode === "stock_out" && (
        <QuickStockOutPanel
          inventory={inventory}
          onMovementRecorded={onRefresh}
        />
      )}

      {/* ===================================================================== */}
      {/* MODE 3: RIWAYAT TRANSAKSI KASIR (WALK-IN POS & PICKUP SELESAI)        */}
      {/* ===================================================================== */}
      {activeMode === "history" && (
        <TijarahCard
          tijarahVariant="default"
          className="rounded-lg overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-border-subtle bg-canvas flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-text-primary">
                Riwayat Nota Kasir &amp; Pickup Selesai
              </h3>
              <p className="text-[11px] text-text-muted">
                Daftar nota yang telah diproses di kasir beserta tombol Re-Print
                struk thermal.
              </p>
            </div>
          </div>

          {cashierHistoryOrders.length === 0 ? (
            <div className="py-12 text-center text-xs text-text-muted">
              Belum ada riwayat transaksi kasir yang tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border-subtle bg-canvas text-text-muted uppercase text-[10px] tracking-wider font-semibold">
                    <th className="py-2.5 px-4">Invoice No</th>
                    <th className="py-2.5 px-4">Jenis Transaksi</th>
                    <th className="py-2.5 px-4">Customer / Agen</th>
                    <th className="py-2.5 px-4">Pembayaran</th>
                    <th className="py-2.5 px-4 text-right">
                      Total &amp; Point Value
                    </th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {cashierHistoryOrders.map((ord) => {
                    const isWalkIn = isPosWalkInOrder(ord);
                    return (
                      <tr
                        key={ord.id}
                        className="hover:bg-canvas/50 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono font-bold text-text-primary">
                          {ord.orderNumber}
                          <span className="block font-sans text-[10px] font-normal text-text-muted">
                            {formatDate(ord.createdAt)}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <TijarahBadge
                            tijarahVariant={isWalkIn ? "primary" : "success"}
                            size="sm"
                          >
                            {isWalkIn ? "Kasir POS Toko" : "Pickup Online"}
                          </TijarahBadge>
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="font-semibold text-text-primary block">
                            {ord.customerName}
                          </span>
                          <span className="text-[10px] text-text-muted">
                            {ord.customerType || "AGEN"}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] font-semibold">
                          {ord.paymentMethod}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          <span className="font-bold text-text-primary block">
                            {formatCurrency(ord.totalAmount)}
                          </span>
                          <span className="text-[10px] text-primary-sage font-semibold">
                            +{ord.totalPoints || 0} TP
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {ord.paymentStatus === "UNPAID" && (
                              <TijarahButton
                                type="button"
                                tijarahVariant="primary"
                                size="sm"
                                onClick={() => setActiveXenditOrder(ord)}
                                className="h-7 px-2.5 text-[11px] font-semibold rounded-md inline-flex items-center gap-1"
                              >
                                <QrCode className="w-3 h-3" />
                                <span>QR / VA Xendit</span>
                              </TijarahButton>
                            )}
                            <TijarahButton
                              type="button"
                              tijarahVariant="outline"
                              size="sm"
                              onClick={() => onOpenReceiptModal(ord)}
                              className="h-7 px-2.5 text-[11px] font-semibold rounded-md inline-flex items-center gap-1"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Re-Print</span>
                            </TijarahButton>
                            <TijarahButton
                              type="button"
                              tijarahVariant="ghost"
                              size="sm"
                              onClick={() => setSelectedOrderForDetail(ord)}
                              className="h-7 px-2 text-[11px] rounded-md"
                            >
                              <Eye className="w-3.5 h-3.5 text-primary-sage" />
                            </TijarahButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TijarahCard>
      )}

      {/* ===================================================================== */}
      {/* MODAL PEMBAYARAN XENDIT DI MEJA KASIR (QRIS / VIRTUAL ACCOUNT / EWALLET) */}
      {/* ===================================================================== */}
      <TijarahModal
        isOpen={!!activeXenditOrder}
        onClose={() => setActiveXenditOrder(null)}
        title="Instruksi Pembayaran Xendit di Meja Kasir"
        description={
          activeXenditOrder
            ? `Tagihan Xendit untuk nota ${activeXenditOrder.orderNumber} (${activeXenditOrder.customerName})`
            : ""
        }
        confirmText="Konfirmasi Lunas & Cetak Struk"
        confirmVariant="primary"
        onConfirm={handleConfirmXenditPaidAtCounter}
        isConfirmLoading={isVerifyingPickup}
        showCancelButton
        cancelText="Tutup"
        maxWidth="md"
      >
        {activeXenditOrder && (
          <div className="space-y-4 py-1 text-xs">
            {/* Ringkasan Tagihan */}
            <div className="p-3.5 rounded-lg bg-canvas border border-border-subtle flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-text-muted block">
                  Metode Xendit
                </span>
                <span className="text-sm font-bold text-text-primary mt-0.5 block">
                  {activeXenditOrder.paymentMethod.replace("_", " ")}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase text-text-muted block">
                  Total Bayar
                </span>
                <span className="text-lg font-mono font-black text-primary-sage tabular-nums">
                  {formatCurrency(activeXenditOrder.totalAmount)}
                </span>
              </div>
            </div>

            {/* Tampilan QRIS / E-Wallet QR Code */}
            {(activeXenditOrder.paymentMethod === "QRIS" ||
              activeXenditOrder.paymentMethod.startsWith("EWALLET_")) && (
              <div className="p-4 rounded-lg bg-surface border border-border-subtle flex flex-col items-center text-center space-y-2.5">
                <span className="text-xs font-bold text-text-primary">
                  Scan QRIS / E-Wallet Xendit
                </span>
                <div className="p-3 bg-white rounded-xl border border-border-subtle">
                  <QRCodeSVG
                    value={
                      activeXenditOrder.qrString ||
                      activeXenditOrder.invoiceUrl ||
                      `TIJARAH-XENDIT:${activeXenditOrder.orderNumber}|${activeXenditOrder.totalAmount}`
                    }
                    size={180}
                    level="M"
                  />
                </div>
                <p className="text-[11px] text-text-muted max-w-xs">
                  Arahkan kamera M-Banking atau aplikasi E-Wallet pelanggan ke
                  kode QR di atas untuk menyelesaikan pembayaran.
                </p>
              </div>
            )}

            {/* Tampilan Nomor Virtual Account Xendit */}
            {activeXenditOrder.paymentMethod.startsWith("VA_") && (
              <div className="p-4 rounded-lg bg-surface border border-border-subtle space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-text-muted">
                    Nomor Virtual Account (
                    {activeXenditOrder.bankCode ||
                      activeXenditOrder.paymentMethod.replace("VA_", "")}
                    )
                  </span>
                  <TijarahBadge tijarahVariant="primary" size="sm">
                    Xendit Fixed VA
                  </TijarahBadge>
                </div>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-canvas border border-border-subtle">
                  <span className="font-mono text-base font-black text-text-primary tracking-wider">
                    {activeXenditOrder.vaNumber || "70014892019283"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const code =
                        activeXenditOrder.vaNumber || "70014892019283";
                      if (
                        typeof navigator !== "undefined" &&
                        navigator.clipboard
                      ) {
                        navigator.clipboard.writeText(code);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 2000);
                      }
                    }}
                    className="h-7 px-2.5 rounded border border-border-subtle bg-surface text-[11px] font-semibold text-primary-sage inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCode ? "Tersalin" : "Salin VA"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Tombol Cek Status Gateway Xendit & Buka Link Invoice */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <TijarahButton
                type="button"
                tijarahVariant="outline"
                size="sm"
                isDisabled={isCheckingXendit}
                onClick={handleSyncXenditStatus}
                className="h-8 px-3 text-xs font-semibold rounded-md inline-flex items-center gap-1.5"
              >
                <RefreshCw
                  className={clsx(
                    "w-3.5 h-3.5",
                    isCheckingXendit && "animate-spin",
                  )}
                />
                <span>
                  {isCheckingXendit
                    ? "Mengecek Xendit..."
                    : "Cek Status Xendit"}
                </span>
              </TijarahButton>

              {activeXenditOrder.invoiceUrl && (
                <a
                  href={activeXenditOrder.invoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-primary-sage hover:underline inline-flex items-center gap-1"
                >
                  <span>Buka Halaman Xendit</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}
      </TijarahModal>

      {/* Modal Lookup Direktori Customer / Agen HNI */}
      <TijarahModal
        isOpen={isCustomerLookupOpen}
        onClose={() => setIsCustomerLookupOpen(false)}
        title="Pilih Customer / Agen HNI Terdaftar"
        description="Pilih data mitra agen atau pelanggan untuk mengisi otomatis ID Member HNI, Nama, dan Domisili."
        showCancelButton
        cancelText="Tutup"
        maxWidth="md"
      >
        <div className="space-y-3 py-1 text-xs">
          <TijarahInput
            type="text"
            value={customerLookupQuery}
            onChange={(e) => setCustomerLookupQuery(e.target.value)}
            placeholder="Cari ID HNI, Nama Agen, atau No. HP..."
            className="h-8 text-xs"
          />
          <div className="max-h-64 overflow-y-auto divide-y divide-border-subtle border border-border-subtle rounded-lg">
            {filteredMembers.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  setCustomerIdInput(m.hniId);
                  setCustomerName(m.name);
                  setCustomerPhone(m.phone);
                  setCustomerAddress(m.address);
                  setCustomerType(m.type);
                  setIsCustomerLookupOpen(false);
                }}
                className="w-full px-3 py-2 text-left hover:bg-canvas flex items-center justify-between gap-2 cursor-pointer"
              >
                <div>
                  <span className="font-bold text-text-primary block">
                    {m.name}
                  </span>
                  <span className="text-[11px] text-text-muted font-mono">
                    ID: {m.hniId} | {m.address}
                  </span>
                </div>
                <TijarahBadge tijarahVariant="primary" size="sm">
                  {m.type}
                </TijarahBadge>
              </button>
            ))}
          </div>
        </div>
      </TijarahModal>

      {/* Modal Verifikasi Serah Terima Pickup di Kasir */}
      <TijarahModal
        isOpen={!!handoverTargetOrder}
        onClose={() => setHandoverTargetOrder(null)}
        title="Verifikasi Serah Terima Pickup di Kasir"
        description={
          handoverTargetOrder
            ? `Konfirmasi penyerahan barang untuk pesanan ${handoverTargetOrder.orderNumber} atas nama ${handoverTargetOrder.customerName}.`
            : ""
        }
        confirmText={
          isVerifyingPickup
            ? "Memverifikasi..."
            : "Konfirmasi Serahkan & Cetak Struk"
        }
        confirmVariant="primary"
        onConfirm={handleConfirmPickupHandover}
        isConfirmLoading={isVerifyingPickup}
        showCancelButton
        cancelText="Batal"
        maxWidth="md"
      >
        {handoverTargetOrder && (
          <div className="space-y-3 py-1 text-xs">
            <div className="p-3 rounded-lg bg-canvas border border-border-subtle space-y-1.5">
              <div className="flex justify-between">
                <span className="text-text-muted">Nomor Pesanan:</span>
                <span className="font-mono font-bold text-text-primary">
                  {handoverTargetOrder.orderNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Nama Pengambil:</span>
                <span className="font-semibold text-text-primary">
                  {handoverTargetOrder.customerName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Total Tagihan:</span>
                <span className="font-bold text-primary-sage tabular-nums">
                  {formatCurrency(handoverTargetOrder.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-muted">Status Pembayaran:</span>
                <TijarahBadge
                  tijarahVariant={
                    handoverTargetOrder.paymentStatus === "PAID"
                      ? "success"
                      : "warning"
                  }
                  size="sm"
                >
                  {handoverTargetOrder.paymentStatus === "PAID"
                    ? "SUDAH LUNAS"
                    : "BAYAR SAAT AMBIL DI KASIR"}
                </TijarahBadge>
              </div>
            </div>

            {handoverTargetOrder.paymentStatus === "UNPAID" && (
              <div className="p-2.5 rounded-lg bg-[var(--badge-warning-bg)] border border-[var(--badge-warning-border)] text-[11px] text-[var(--badge-warning-text)] font-medium">
                Perhatian: Pesanan ini belum dibayar online. Pastikan kasir
                telah menerima pembayaran sebesar{" "}
                <strong>
                  {formatCurrency(handoverTargetOrder.totalAmount)}
                </strong>{" "}
                sebelum menyerahkan barang.
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-text-primary block">
                Kode Nota / QR Verifikasi Pengambil
              </label>
              <TijarahInput
                type="text"
                value={handoverVerifyCode}
                onChange={(e) => setHandoverVerifyCode(e.target.value)}
                placeholder="Masukkan atau scan nomor pesanan..."
                className="h-8 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-text-primary block">
                Catatan Serah Terima Kasir (Opsional)
              </label>
              <TijarahInput
                type="text"
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="Contoh: Diambil langsung oleh pembeli, barang lengkap..."
                className="h-8 text-xs"
              />
            </div>
          </div>
        )}
      </TijarahModal>

      {/* Modal Detail Pesanan */}
      <OrderDetailModal
        isOpen={!!selectedOrderForDetail}
        onClose={() => setSelectedOrderForDetail(null)}
        order={selectedOrderForDetail}
        onPrintReceipt={(ord) => onOpenReceiptModal(ord)}
        onComplete={(orderId) => onVerifyPickupOrder({ orderId })}
      />
    </div>
  );
};

export default CashierPanel;
