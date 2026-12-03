"use client";

import React, { useState } from "react";
import { useLocale } from "next-intl";
import { Truck, MapPin, CheckCircle2, Building2, Phone, Plus } from "lucide-react";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahModal } from "@/components/atom/tijarahModal";
import { TijarahSelect } from "@/components/atom/tijarahSelect";
import { AddressForm } from "@/modules/profile/components/organism/form/addressForm";
import { useUserAddresses } from "@/modules/profile/hooks/useUserAddresses";
import { showToast } from "@/utils/toast";
import { ShippingType } from "../../types/shop.types";
import { AddressData } from "@/modules/profile/types/profile.types";
import { formatCurrency } from "@/utils/formatters";
import { CourierOptionCard, CourierOption } from "@/components/molecules/CourierOptionCard";

export interface ShippingMethodSelectorProps {
  shippingType: ShippingType;
  onSelectShippingType: (type: ShippingType) => void;
  addresses: AddressData[];
  selectedAddressId: string;
  onSelectAddressId: (id: string) => void;
  customAddressText: string;
  onChangeCustomAddress: (text: string) => void;
  courier: string;
  onSelectCourier: (courier: string) => void;
  selectedPoolStop?: string;
  onSelectPoolStop?: (stop: string) => void;
  notes: string;
  onChangeNotes: (notes: string) => void;
  courierOptions?: CourierOption[];
  isCustomAddressRequired?: boolean;
}

export const ShippingMethodSelector: React.FC<ShippingMethodSelectorProps> = ({
  shippingType,
  onSelectShippingType,
  addresses,
  selectedAddressId,
  onSelectAddressId,
  customAddressText,
  onChangeCustomAddress,
  courier,
  onSelectCourier,
  selectedPoolStop = "",
  onSelectPoolStop,
  notes,
  onChangeNotes,
  courierOptions,
  isCustomAddressRequired = false,
}) => {
  const locale = useLocale();
  const isEn = locale === "en";
  const [isAddAddressOpen, setIsAddAddressOpen] = useState(false);
  const { addAddress, isSubmitting: isSavingAddress } = useUserAddresses();

  const handleCreateCheckoutAddress = async (data: any) => {
    const created = await addAddress({
      ...data,
      isPrimary: addresses.length === 0,
    });
    if (created?.id) {
      onSelectAddressId(created.id);
    }
    setIsAddAddressOpen(false);
    showToast.success("Alamat Ditambahkan", "Alamat pengiriman baru berhasil dipilih.");
  };
  const activeOptions = courierOptions || [];
  const travelPoolOptions = activeOptions.filter(
    (c) => c.deliveryCategory === "TRAVEL_POOL_DROPOFF" || c.id.startsWith("TRV_")
  );
  const aggregatorOptions = activeOptions.filter(
    (c) => c.deliveryCategory !== "TRAVEL_POOL_DROPOFF" && !c.id.startsWith("TRV_")
  );
  const selectedCourierObj = activeOptions.find((c) => c.id === courier);
  const isTravelPoolSelected =
    selectedCourierObj?.deliveryCategory === "TRAVEL_POOL_DROPOFF" ||
    courier.startsWith("TRV_");
  const poolStops = Array.isArray(selectedCourierObj?.poolStops) ? selectedCourierObj.poolStops : [];
  return (
    <div className="flex flex-col gap-4">
      {/* 1. Fulfillment Type Tabs (Delivery vs Pickup) */}
      <div
        data-tour="checkout-fulfillment"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-canvas p-1 rounded-xl border border-border-subtle"
      >
        <button
          type="button"
          onClick={() => onSelectShippingType("DELIVERY")}
          className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            shippingType === "DELIVERY"
              ? "bg-primary-sage text-surface"
              : "text-text-muted hover:text-text-primary"
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Diantar Kurir / Travel</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectShippingType("PICKUP")}
          className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            shippingType === "PICKUP"
              ? "bg-primary-sage text-surface"
              : "text-text-muted hover:text-text-primary"
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>Ambil di Toko BC3</span>
        </button>
      </div>

      {/* 2. Options Content */}
      {shippingType === "DELIVERY" ? (
        <div className="flex flex-col gap-3.5">
          {/* Address Picker */}
          <div data-tour="checkout-address">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold text-text-primary">
                {addresses.length > 0
                  ? "Alamat Pengiriman"
                  : isCustomAddressRequired
                  ? "Alamat / Daerah Tujuan Pengiriman *"
                  : "Alamat / Patokan Tambahan (Opsional)"}
              </span>
              <TijarahButton
                type="button"
                tijarahVariant="outline"
                size="sm"
                onClick={() => setIsAddAddressOpen(true)}
                className="text-xs font-bold h-7 px-2.5 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Alamat Baru</span>
              </TijarahButton>
            </div>

            {addresses.length > 0 ? (
              <div className="grid grid-cols-1 gap-2">
                {addresses.map((addr) => {
                  const isSelected = selectedAddressId === addr.id;
                  return (
                    <div
                      key={addr.id}
                      onClick={() => onSelectAddressId(addr.id)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                        isSelected
                          ? "border-primary-sage bg-primary-sage/10 shadow-xs"
                          : "border-border-subtle bg-surface hover:border-primary-sage/40"
                      }`}
                    >
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-text-primary">
                            {addr.recipientName}
                          </span>
                          {addr.isPrimary && (
                            <TijarahBadge tijarahVariant="primary" className="text-[10px]">
                              Utama
                            </TijarahBadge>
                          )}
                        </div>
                        <p className="text-xs text-text-primary leading-relaxed">
                          {addr.fullAddress}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          Kec. {addr.district}, {addr.city}, {addr.province} {addr.postalCode}
                        </p>
                        {addr.notes && (
                          <p className="text-[11px] text-primary-sage italic truncate">
                            Catatan/Pin: {addr.notes}
                          </p>
                        )}
                        <span className="text-[11px] text-text-muted font-mono flex items-center gap-1.5">
                          <Phone className="w-3 h-3 text-primary-sage shrink-0" />
                          <span>{addr.phoneNumber}</span>
                        </span>
                      </div>
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-primary-sage shrink-0 mt-0.5" />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50/80 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    {isEn ? (
                      <>
                        <strong>No registered address</strong> in your profile. Please add an address first so matching shipping methods and live rates (Biteship / Travel) can be displayed.
                      </>
                    ) : (
                      <>
                        <strong>Belum ada alamat terdaftar</strong> di profil Anda. Tambahkan alamat agar tarif &amp; metode pengiriman (Biteship / Travel) yang sesuai dapat ditampilkan.
                      </>
                    )}
                  </span>
                  <TijarahButton
                    type="button"
                    size="sm"
                    tijarahVariant="primary"
                    onClick={() => setIsAddAddressOpen(true)}
                    className="text-xs h-7 px-3 shrink-0"
                  >
                    {isEn ? "+ Add Address" : "+ Tambah Alamat"}
                  </TijarahButton>
                </div>
                <TijarahInput
                  id="custom-address-input"
                  placeholder="Atau masukkan alamat lengkap penerima dan nomor telepon..."
                  value={customAddressText}
                  onChange={(e) => onChangeCustomAddress(e.target.value)}
                  startContent={<MapPin className="w-4 h-4 text-text-muted" />}
                />
              </div>
            )}
          </div>

          {/* Courier Selection: Travel Pool Drop-Off vs Shipping Aggregator */}
          <div data-tour="checkout-couriers" className="space-y-4">
            {travelPoolOptions.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-text-primary">
                    Travel &amp; Minibus Langganan BC (Khusus Rute Wilayah)
                  </span>
                  <span className="text-[11px] font-medium text-text-muted">
                    Antar ke Pool
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {travelPoolOptions.map((c) => (
                    <CourierOptionCard
                      key={c.id}
                      courier={c}
                      isSelected={courier === c.id}
                      onSelect={onSelectCourier}
                    />
                  ))}
                </div>
              </div>
            )}

            {isTravelPoolSelected && selectedCourierObj && (
              <div className="p-3.5 rounded-xl bg-primary-sage/8 border border-primary-sage/25 space-y-3 text-xs">
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-primary-sage shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold text-text-primary">
                      Alur Pengantaran ke Pool: {selectedCourierObj.originPoolName || selectedCourierObj.name}
                    </p>
                    <p className="text-[11px] text-text-muted leading-relaxed">
                      Tim BC akan mengantarkan paket ke pool/loket keberangkatan
                      {selectedCourierObj.originPoolAddress ? ` (${selectedCourierObj.originPoolAddress})` : ""}.{" "}
                      {selectedCourierObj.travelFeeMode === "PAY_AT_POOL"
                        ? "Ongkos titip travel dibayarkan penerima saat pengambilan di pool tujuan."
                        : "Ongkos kirim ditambahkan ke total pembelian saat checkout."}
                    </p>
                  </div>
                </div>

                {poolStops.length > 0 && onSelectPoolStop && (
                  <div>
                    <label className="text-xs font-bold text-text-primary block mb-1">
                      Pilih Pool Tujuan / Titik Perhentian *
                    </label>
                    <TijarahSelect
                      aria-label="Pilih Pool Tujuan / Titik Perhentian"
                      selectedKey={selectedPoolStop || poolStops[0]}
                      onSelectionChange={(k) => {
                        if (k) onSelectPoolStop(String(k));
                      }}
                      placeholder="Pilih pool tujuan atau titik perhentian..."
                    >
                      {poolStops.map((stop) => (
                        <TijarahSelect.Item key={stop} id={stop} textValue={stop}>
                          {stop}
                        </TijarahSelect.Item>
                      ))}
                    </TijarahSelect>
                  </div>
                )}
              </div>
            )}

            {aggregatorOptions.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-text-primary">
                    Ekspedisi Reguler (Shipping Aggregator — Antar ke Alamat)
                  </span>
                  <TijarahBadge tijarahVariant="secondary" className="text-[10px]">
                    Door-to-Door
                  </TijarahBadge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {aggregatorOptions.map((c) => (
                    <CourierOptionCard
                      key={c.id}
                      courier={c}
                      isSelected={courier === c.id}
                      onSelect={onSelectCourier}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Courier Delivery Notes */}
          <div>
            <TijarahInput
              id="delivery-notes"
              label="Catatan Khusus Pengiriman (Opsional)"
              placeholder="Contoh: Titip di loket Travel L300 Aur Kuning..."
              value={notes}
              onChange={(e) => onChangeNotes(e.target.value)}
            />
          </div>
        </div>
      ) : (
        /* Pickup Information Card */
        <div className="p-4 rounded-2xl bg-canvas border border-border-subtle flex flex-col gap-2">
          <div className="flex items-center gap-2 text-primary-sage">
            <Building2 className="w-5 h-5 shrink-0" />
            <h4 className="text-xs sm:text-sm font-extrabold text-text-primary">
              Outlet Resmi BC HNI 3 Bukittinggi (Verifikasi Kasir)
            </h4>
          </div>
          <p className="text-xs text-text-muted leading-relaxed">
            Jl. Raya Bukittinggi - Payakumbuh KM 4, Kota Bukittinggi, Sumatera Barat.
          </p>
          <div className="p-2.5 rounded-xl bg-primary-sage/10 border border-primary-sage/20 text-xs text-text-primary flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-primary-sage shrink-0 mt-0.5" />
            <span>
              <strong>Alur Pickup:</strong> Tunjukkan kode pesanan atau QR nota kepada kasir saat mengambil barang di toko untuk verifikasi serah terima langsung.
            </span>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-border-subtle">
            <span className="text-text-muted font-medium">Biaya Pengambilan:</span>
            <span className="font-bold text-status-success">Gratis (Rp 0)</span>
          </div>
        </div>
      )}

      {/* Modal Tambah Alamat Baru di Checkout (Lengkap + Share Location) */}
      <TijarahModal
        isOpen={isAddAddressOpen}
        onClose={() => setIsAddAddressOpen(false)}
        title="Tambah Alamat Pengiriman Baru"
        description="Lengkapi detail alamat pengiriman (seperti kecamatan, kota, provinsi, kode pos) atau gunakan Share Location GPS."
        maxWidth="lg"
        showCancelButton={false}
        hideFooter
        showCloseIcon
      >
        <AddressForm
          onSubmit={handleCreateCheckoutAddress}
          onCancel={() => setIsAddAddressOpen(false)}
          isLoading={isSavingAddress}
        />
      </TijarahModal>
    </div>
  );
};
export default ShippingMethodSelector;
