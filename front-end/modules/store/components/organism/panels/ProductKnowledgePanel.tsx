"use client";

import React, { useMemo, useState } from "react";
import type {
  StoreProductKnowledge,
  StoreProductTestimonial,
} from "../../../types/store.types";
import type {
  ProductKnowledgePayload,
  TestimonialPayload,
} from "../../../api/store.api";
import { ProductKnowledgeEditorView } from "./ProductKnowledgeEditorView";
import { TestimonialFormModal } from "../modals/TestimonialFormModal";
import { DeleteConfirmModal } from "../modals/DeleteConfirmModal";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahButton } from "@/components/atom/tijarahButton";
import {
  BookOpen,
  Sparkles,
  Plus,
  Edit2,
  Trash2,
  Star,
  CheckCircle2,
  AlertCircle,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Award,
  Search,
  FlaskConical,
  AlertTriangle,
  ClipboardList,
  FileSpreadsheet,
} from "lucide-react";
import { KhasitTableEditor } from "@/modules/khasit/components/KhasitTableEditor";

export interface IProductKnowledgePanelProps {
  products: StoreProductKnowledge[];
  isLoading: boolean;
  onRefresh: () => void;
  onCreateProduct?: (payload: ProductKnowledgePayload) => Promise<any>;
  onUpdateProduct?: (params: { id: string; payload: ProductKnowledgePayload }) => Promise<any>;
  onDeleteProduct?: (id: string) => Promise<any>;
  onSaveTestimonial?: (params: { productId: string; payload: TestimonialPayload }) => Promise<any>;
  onDeleteTestimonial?: (params: { productId: string; testimonialId: string }) => Promise<any>;
  isSaving?: boolean;
  isDeleting?: boolean;
}

export const ProductKnowledgePanel: React.FC<IProductKnowledgePanelProps> = ({
  products,
  isLoading,
  onRefresh,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onSaveTestimonial,
  onDeleteTestimonial,
  isSaving = false,
  isDeleting = false,
}) => {
  const [viewMode, setViewMode] = useState<"CARDS" | "SPREADSHEET">("CARDS");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const [selectedProduct, setSelectedProduct] = useState<StoreProductKnowledge | null>(
    products[0] || null
  );

  const [isEditorViewOpen, setIsEditorViewOpen] = useState(false);
  const [productForEdit, setProductForEdit] = useState<StoreProductKnowledge | null>(null);
  const [productForDelete, setProductForDelete] = useState<StoreProductKnowledge | null>(null);

  const [isTestimonialModalOpen, setIsTestimonialModalOpen] = useState(false);
  const [testimonialForDelete, setTestimonialForDelete] = useState<StoreProductTestimonial | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["ALL", ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.benefits.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const activeProduct =
    filteredProducts.find((p) => p.id === selectedProduct?.id) ||
    filteredProducts[0] ||
    products[0] ||
    null;

  const handleOpenCreateProduct = () => {
    setProductForEdit(null);
    setIsEditorViewOpen(true);
  };

  const handleSubmitProductForm = async (payload: ProductKnowledgePayload) => {
    if (productForEdit && onUpdateProduct) {
      await onUpdateProduct({ id: productForEdit.id, payload });
    } else if (onCreateProduct) {
      await onCreateProduct(payload);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!productForDelete || !onDeleteProduct) return;
    await onDeleteProduct(productForDelete.id);
    setProductForDelete(null);
    if (selectedProduct?.id === productForDelete.id) {
      setSelectedProduct(products[1] || null);
    }
  };

  const handleSubmitTestimonial = async (payload: TestimonialPayload) => {
    if (!activeProduct || !onSaveTestimonial) return;
    await onSaveTestimonial({ productId: activeProduct.id, payload });
  };

  const handleConfirmDeleteTestimonial = async () => {
    if (!testimonialForDelete || !onDeleteTestimonial) return;
    await onDeleteTestimonial({
      productId: activeProduct?.id || "",
      testimonialId: testimonialForDelete.id,
    });
    setTestimonialForDelete(null);
  };

  const fallbackImage = "/images/bc3-storefront.jpg";

  if (isEditorViewOpen) {
    return (
      <ProductKnowledgeEditorView
        knowledge={productForEdit}
        onBack={() => setIsEditorViewOpen(false)}
        onSubmit={handleSubmitProductForm}
        isLoading={isSaving}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-primary-sage/10 text-primary-sage flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-text-primary tracking-tight">
              Benefit, Khasiat &amp; Komposisi Produk
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-text-muted">
            Monograf resmi manfaat produk, komposisi bahan aktif, legalitas BPOM/Halal, aturan pakai, dan ulasan mitra.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-canvas border border-border-subtle p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode("CARDS")}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                viewMode === "CARDS"
                  ? "bg-primary-sage text-white"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Monograf</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("SPREADSHEET")}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                viewMode === "SPREADSHEET"
                  ? "bg-primary-sage text-white"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Spreadsheet</span>
            </button>
          </div>

          <TijarahButton
            type="button"
            heroVariant="outline"
            size="sm"
            onClick={onRefresh}
            isLoading={isLoading}
            className="text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            <span>Segarkan</span>
          </TijarahButton>

          <TijarahButton
            type="button"
            tijarahVariant="primary"
            size="sm"
            onClick={handleOpenCreateProduct}
            className="text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Khasiat</span>
          </TijarahButton>
        </div>
      </div>

      {viewMode === "SPREADSHEET" ? (
        <KhasitTableEditor initialProducts={products} onSavedSuccess={onRefresh} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Directory: Search + Category Filter + Product List */}
          <div className="lg:col-span-4 bg-surface border border-border-subtle rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-text-primary uppercase tracking-wider">
                Daftar Produk ({filteredProducts.length})
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari produk, SKU, atau khasiat..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-border-subtle bg-canvas text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary-sage"
              />
            </div>

            {categories.length > 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-primary-sage text-white"
                        : "bg-canvas text-text-muted hover:text-text-primary border border-border-subtle"
                    }`}
                  >
                    {cat === "ALL" ? "Semua" : cat}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1.5 max-h-[640px] overflow-y-auto pr-0.5">
              {filteredProducts.length === 0 ? (
                <div className="py-8 text-center text-xs text-text-muted">
                  Tidak ada produk yang cocok.
                </div>
              ) : (
                filteredProducts.map((item) => {
                  const isSelected = activeProduct?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedProduct(item)}
                      className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                        isSelected
                          ? "bg-primary-sage/10 border-primary-sage/40"
                          : "bg-canvas/50 border-transparent hover:border-border-subtle hover:bg-canvas"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-11 h-11 rounded-lg border border-border-subtle overflow-hidden bg-canvas shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.imageUrl || fallbackImage}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = fallbackImage;
                            }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] text-primary-sage font-bold">
                              {item.sku}
                            </span>
                            <span className="text-[10px] text-text-muted truncate">
                              • {item.category}
                            </span>
                          </div>
                          <h4 className="font-bold text-xs text-text-primary truncate mt-0.5">
                            {item.name}
                          </h4>
                          <span className="text-[10px] text-text-muted block">
                            {item.benefits.length} Khasiat • {item.testimonials.length} Ulasan
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <TijarahButton
                          type="button"
                          heroVariant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProductForEdit(item);
                            setIsEditorViewOpen(true);
                          }}
                          className="text-xs px-1.5 h-7 text-primary-sage"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </TijarahButton>
                        <TijarahButton
                          type="button"
                          heroVariant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProductForDelete(item);
                          }}
                          className="text-xs px-1.5 h-7 text-status-danger hover:bg-status-danger/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </TijarahButton>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Monograph View: Benefits, Composition, Usage, Testimonials */}
          <div className="lg:col-span-8 space-y-5">
            {activeProduct ? (
              <>
                <TijarahCard
                  tijarahVariant="default"
                  className="p-5 sm:p-6 border border-border-subtle bg-surface rounded-2xl space-y-6"
                >
                  {/* Product Identity Hero */}
                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 pb-5 border-b border-border-subtle">
                    <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl border border-border-subtle overflow-hidden bg-canvas shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeProduct.imageUrl || fallbackImage}
                        alt={activeProduct.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = fallbackImage;
                        }}
                      />
                    </div>

                    <div className="flex-1 w-full space-y-3 text-center sm:text-left">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-bold text-primary-sage bg-primary-sage/10 px-2.5 py-0.5 rounded-md border border-primary-sage/20">
                              {activeProduct.sku}
                            </span>
                            <span className="text-[11px] text-text-muted font-semibold bg-canvas px-2.5 py-0.5 rounded-md border border-border-subtle">
                              {activeProduct.category}
                            </span>
                          </div>
                          <h3 className="text-xl sm:text-2xl font-extrabold text-text-primary mt-2 leading-snug">
                            {activeProduct.name}
                          </h3>
                        </div>

                        <TijarahButton
                          type="button"
                          tijarahVariant="secondary"
                          size="sm"
                          onClick={() => {
                            setProductForEdit(activeProduct);
                            setIsEditorViewOpen(true);
                          }}
                          className="text-xs font-bold flex items-center gap-1.5 self-center sm:self-start"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-primary-sage" />
                          <span>Edit Khasiat</span>
                        </TijarahButton>
                      </div>

                      <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>BPOM: {activeProduct.bpomNumber}</span>
                        </div>
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary-sage/10 text-primary-sage border border-primary-sage/20 text-xs font-semibold">
                          <Award className="w-3.5 h-3.5 shrink-0" />
                          <span>{activeProduct.halalNumber}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Benefits & Composition Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-canvas border border-border-subtle space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-primary-sage flex items-center gap-1.5 uppercase tracking-wider">
                          <Sparkles className="w-3.5 h-3.5" />
                          Khasiat &amp; Manfaat Utama
                        </span>
                        <span className="text-[10px] font-bold text-text-muted">
                          {activeProduct.benefits.length} Poin
                        </span>
                      </div>
                      <ul className="space-y-2 text-xs text-text-primary">
                        {activeProduct.benefits.map((benefit, idx) => (
                          <li key={idx} className="flex items-start gap-2 leading-relaxed">
                            <CheckCircle2 className="w-3.5 h-3.5 text-status-success shrink-0 mt-0.5" />
                            <span>{benefit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-xl bg-canvas border border-border-subtle space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-primary-sage flex items-center gap-1.5 uppercase tracking-wider">
                          <FlaskConical className="w-3.5 h-3.5" />
                          Komposisi Bahan Alami
                        </span>
                        <span className="text-[10px] font-bold text-text-muted">
                          {activeProduct.composition.length} Bahan
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeProduct.composition.map((comp, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center px-2.5 py-1 rounded-lg bg-surface border border-border-subtle text-xs text-text-primary font-medium"
                          >
                            {comp}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Usage Rules & Contraindications */}
                  <div className="grid grid-cols-1 gap-3">
                    <div className="p-4 rounded-xl bg-primary-sage/8 border border-primary-sage/20 text-xs space-y-1.5">
                      <span className="font-bold text-text-primary flex items-center gap-1.5 text-[11px] uppercase tracking-wider">
                        <ClipboardList className="w-3.5 h-3.5 text-primary-sage" />
                        Anjuran Aturan Pakai
                      </span>
                      <p className="text-text-primary leading-relaxed">{activeProduct.usageRules}</p>
                    </div>

                    {activeProduct.contraindications && (
                      <div className="p-3.5 rounded-xl bg-status-warning/10 border border-status-warning/25 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold text-status-warning block text-[11px] uppercase tracking-wider">
                            Perhatian &amp; Kontraindikasi
                          </span>
                          <p className="text-text-primary mt-0.5 leading-relaxed">
                            {activeProduct.contraindications}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </TijarahCard>

                {/* Testimonials Card */}
                <TijarahCard
                  tijarahVariant="default"
                  className="p-5 sm:p-6 border border-border-subtle bg-surface rounded-2xl space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle">
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-text-primary flex items-center gap-2">
                        <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                        <span>Testimoni Mitra &amp; Konsumen ({activeProduct.testimonials.length})</span>
                      </h4>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        Pengalaman nyata penggunaan herba untuk edukasi pembeli dan mitra keagenan.
                      </p>
                    </div>

                    <TijarahButton
                      type="button"
                      heroVariant="outline"
                      size="sm"
                      onClick={() => setIsTestimonialModalOpen(true)}
                      className="text-xs font-bold flex items-center gap-1.5"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Tulis Testimoni</span>
                    </TijarahButton>
                  </div>

                  {activeProduct.testimonials.length === 0 ? (
                    <div className="py-8 text-center text-text-muted text-xs flex flex-col items-center justify-center gap-2">
                      <AlertCircle className="w-5 h-5 text-text-muted" />
                      <span>Belum ada testimoni untuk produk herba ini.</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeProduct.testimonials.map((tst) => (
                        <div
                          key={tst.id}
                          className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-xs text-text-primary block">
                                {tst.customerName}
                              </span>
                              <span className="text-[10px] text-text-muted">{tst.customerRole}</span>
                            </div>

                            <div className="flex items-center gap-0.5">
                              {[...Array(5)].map((_, i) => (
                                <Star
                                  key={i}
                                  className={`w-3 h-3 ${
                                    i < tst.rating
                                      ? "text-amber-500 fill-amber-500"
                                      : "text-text-muted/30"
                                  }`}
                                />
                              ))}
                            </div>
                          </div>

                          <p className="text-xs text-text-muted italic leading-relaxed">
                            &ldquo;{tst.content}&rdquo;
                          </p>

                          <div className="flex items-center justify-between text-[10px] text-text-muted pt-1 border-t border-border-subtle">
                            <span>{tst.date}</span>
                            <TijarahButton
                              type="button"
                              heroVariant="ghost"
                              size="sm"
                              onClick={() => setTestimonialForDelete(tst)}
                              className="text-status-danger h-5 px-1.5 text-[10px] hover:bg-status-danger/10"
                            >
                              Hapus
                            </TijarahButton>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </TijarahCard>
              </>
            ) : (
              <div className="p-12 text-center text-text-muted text-xs bg-surface border border-border-subtle rounded-2xl">
                Pilih produk herba di sisi kiri untuk melihat rincian khasiat dan testimoni.
              </div>
            )}
          </div>
        </div>
      )}

      <TestimonialFormModal
        isOpen={isTestimonialModalOpen}
        onClose={() => setIsTestimonialModalOpen(false)}
        productName={activeProduct?.name || ""}
        testimonial={null}
        onSubmit={handleSubmitTestimonial}
        isLoading={isSaving}
      />

      <DeleteConfirmModal
        isOpen={!!productForDelete}
        onClose={() => setProductForDelete(null)}
        title="Hapus Katalog Khasiat Produk?"
        itemName={productForDelete?.name || ""}
        description={`Apakah Anda yakin ingin menghapus data khasiat dan komposisi "${productForDelete?.name}"? Tindakan ini tidak dapat dibatalkan.`}
        onConfirm={handleConfirmDeleteProduct}
        isLoading={isDeleting}
      />

      <DeleteConfirmModal
        isOpen={!!testimonialForDelete}
        onClose={() => setTestimonialForDelete(null)}
        title="Hapus Testimoni Pelanggan?"
        itemName={`Testimoni ${testimonialForDelete?.customerName || ""}`}
        description={`Hapus testimoni dari "${testimonialForDelete?.customerName}"?`}
        onConfirm={handleConfirmDeleteTestimonial}
        isLoading={isDeleting}
      />
    </div>
  );
};

export default ProductKnowledgePanel;
