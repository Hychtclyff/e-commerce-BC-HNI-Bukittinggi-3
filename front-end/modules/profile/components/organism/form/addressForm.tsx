"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { useForm, Controller, Form } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Truck, MapPin, Loader2, ExternalLink } from "lucide-react";
import { clampIndonesianPhoneInput } from "@/utils/phone";

const MapAddressPicker = dynamic(
    () => import("@/components/molecules/MapAddressPicker").then((m) => m.MapAddressPicker),
    {
        ssr: false,
        loading: () => (
            <div className="w-full h-52 rounded-xl border border-border-subtle bg-canvas animate-pulse flex items-center justify-center text-xs text-text-muted">
                Memuat peta lokasi...
            </div>
        ),
    }
);

import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahTextArea } from "@/components/atom/tijarahTextArea";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahAlert } from "@/components/atom/tijarahAlert";
import { showToast } from "@/utils/toast";
import {
    getAddressSchema,
    AddressFormData,
} from "@/modules/profile/schemas/address.schema";

export interface AddressFormProps {
    onSubmit: (data: AddressFormData) => Promise<any> | any;
    onCancel?: () => void;
    isLoading?: boolean;
    defaultValues?: Partial<AddressFormData>;
}

export const AddressForm: React.FC<AddressFormProps> = ({
    onSubmit,
    onCancel,
    isLoading = false,
    defaultValues,
}) => {
    const t = useTranslations("addressForm");
    const tBtn = useTranslations("commonBtn");
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [isLocating, setIsLocating] = useState(false);
    const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);

    const {
        control,
        handleSubmit,
        reset,
        setValue,
        getValues,
        formState: { errors, isSubmitting },
    } = useForm<AddressFormData>({
        resolver: zodResolver(getAddressSchema(t)),
        defaultValues: {
            recipientName: defaultValues?.recipientName || "",
            phoneNumber: defaultValues?.phoneNumber || "",
            fullAddress: defaultValues?.fullAddress || "",
            district: defaultValues?.district || "",
            city: defaultValues?.city || "Bukittinggi",
            province: defaultValues?.province || "Sumatera Barat",
            postalCode: defaultValues?.postalCode || "26181",
            notes: defaultValues?.notes || "",
        },
    });

    const applyCoordinatesAndReverseGeocode = async (lat: number, lng: number) => {
        setGpsCoords({ lat, lng });

        const mapsUrl = `https://maps.google.com/?q=${lat},${lng}`;
        const prevNotes = String(getValues("notes") || "").replace(/\[GPS:[^\]]+\]\s*/g, "").trim();
        setValue("notes", `${prevNotes ? prevNotes + " " : ""}[GPS: ${mapsUrl}]`, { shouldDirty: true });

        setIsLocating(true);
        try {
            const resp = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`,
                { headers: { "Accept-Language": "id" } }
            );
            if (resp.ok) {
                const geo = await resp.json();
                const addr = geo?.address || {};
                const streetParts = [addr.road, addr.house_number, addr.neighbourhood || addr.hamlet, addr.suburb || addr.village]
                    .filter(Boolean)
                    .join(", ");
                if (streetParts || geo?.display_name) {
                    setValue("fullAddress", streetParts || geo.display_name, { shouldValidate: true });
                }
                const district =
                    addr.city_district ||
                    addr.subdistrict ||
                    addr.suburb ||
                    addr.village ||
                    addr.town ||
                    addr.county ||
                    addr.municipality ||
                    "";
                const city = addr.city || addr.town || addr.municipality || addr.regency || addr.county || "";
                const province = addr.state || "";
                const postal = addr.postcode || "";

                const resolvedDistrict = district || city || `${lat}, ${lng}`;
                setValue("district", resolvedDistrict, { shouldValidate: true });
                if (city) setValue("city", city, { shouldValidate: true });
                if (province) setValue("province", province, { shouldValidate: true });
                if (postal) setValue("postalCode", postal, { shouldValidate: true });
            }
            showToast.success("Lokasi Dipilih", "Koordinat & alamat berhasil diisi otomatis.");
        } catch {
            if (!getValues("district")?.trim()) {
                setValue("district", getValues("city")?.trim() || `${lat}, ${lng}`, { shouldValidate: true });
            }
            showToast.success("Koordinat Dipasang", "Titik lokasi berhasil disematkan ke catatan kurir.");
        } finally {
            setIsLocating(false);
        }
    };

    const handleShareLocation = () => {
        if (typeof window === "undefined" || !navigator.geolocation) {
            showToast.error("Lokasi Tidak Didukung", "Browser Anda tidak mendukung fitur Share Location GPS.");
            return;
        }
        setIsLocating(true);
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const lat = Number(pos.coords.latitude.toFixed(6));
                const lng = Number(pos.coords.longitude.toFixed(6));
                await applyCoordinatesAndReverseGeocode(lat, lng);
            },
            (err) => {
                setIsLocating(false);
                showToast.error(
                    "Gagal Mengambil Lokasi",
                    err?.message || "Pastikan izin akses lokasi (GPS) aktif di browser."
                );
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    };

    const handleFormSubmit = async (data: AddressFormData) => {
        setSubmitError(null);
        try {
            const resolvedDistrict =
                data.district?.trim() ||
                data.city?.trim() ||
                (gpsCoords ? `${gpsCoords.lat}, ${gpsCoords.lng}` : "-");
            await onSubmit({ ...data, district: resolvedDistrict });
            reset();
            setGpsCoords(null);
        } catch (err: any) {
            setSubmitError(err?.message || "Gagal menyimpan alamat");
        }
    };

    return (
        <Form
            control={control}
            onSubmit={({ data }) => handleFormSubmit(data)}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
            {/* Share Location GPS Bar + Interactive Map Picker */}
            <div className="sm:col-span-2 p-3.5 rounded-xl border border-primary-sage/30 bg-primary-sage/5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                        <MapPin className="w-4 h-4 text-primary-sage shrink-0" />
                        <div>
                            <span className="font-bold text-text-primary block">
                                Pilih Titik Lokasi di Peta / GPS
                            </span>
                            <span className="text-[11px] text-text-muted">
                                {gpsCoords
                                    ? `Titik terpasang: ${gpsCoords.lat}, ${gpsCoords.lng}`
                                    : "Klik peta, cari lokasi, atau gunakan GPS untuk mengisi alamat otomatis"}
                            </span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {gpsCoords && (
                            <a
                                href={`https://maps.google.com/?q=${gpsCoords.lat},${gpsCoords.lng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-sage hover:underline"
                            >
                                <span>Lihat Maps</span>
                                <ExternalLink className="w-3 h-3" />
                            </a>
                        )}
                        <TijarahButton
                            type="button"
                            tijarahVariant="outline"
                            size="sm"
                            onClick={handleShareLocation}
                            isDisabled={isLocating}
                            className="text-xs font-bold flex items-center gap-1.5"
                        >
                            {isLocating ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <MapPin className="w-3.5 h-3.5 text-primary-sage" />
                            )}
                            <span>{isLocating ? "Mendeteksi..." : "Gunakan Lokasi Saat Ini"}</span>
                        </TijarahButton>
                    </div>
                </div>

                <MapAddressPicker
                    coords={gpsCoords}
                    onPickLocation={(lat, lng) => {
                        void applyCoordinatesAndReverseGeocode(lat, lng);
                    }}
                />
            </div>
            {submitError && (
                <div className="sm:col-span-2">
                    <TijarahAlert
                        tijarahVariant="danger"
                        title="Gagal"
                        description={submitError}
                        className="mb-2"
                    />
                </div>
            )}

            {/* Nama Penerima */}
            <Controller
                name="recipientName"
                control={control}
                render={({ field }) => (
                    <TijarahInput
                        {...field}
                        id="addr-recipient"
                        type="text"
                        label={t("recipientName")}
                        placeholder={t("recipientNamePlaceholder")}
                        isInvalid={!!errors.recipientName}
                        errorMessage={errors.recipientName?.message}
                        required
                    />
                )}
            />

            {/* Nomor Telepon / WA */}
            <Controller
                name="phoneNumber"
                control={control}
                render={({ field }) => (
                    <TijarahInput
                        {...field}
                        id="addr-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={15}
                        onChange={(e) => field.onChange(clampIndonesianPhoneInput(e.target.value))}
                        label={t("phone")}
                        placeholder={t("phonePlaceholder")}
                        isInvalid={!!errors.phoneNumber}
                        errorMessage={errors.phoneNumber?.message}
                        required
                    />
                )}
            />

            {/* Alamat Lengkap */}
            <div className="sm:col-span-2">
                <Controller
                    name="fullAddress"
                    control={control}
                    render={({ field }) => (
                        <div>
                            <TijarahTextArea
                                {...field}
                                id="addr-full"
                                label={t("fullAddress")}
                                placeholder={t("fullAddressPlaceholder")}
                                tijarahVariant={errors.fullAddress ? "error" : "primary"}
                                required
                            />
                            {errors.fullAddress && (
                                <p className="text-xs text-status-danger mt-1">
                                    {errors.fullAddress.message}
                                </p>
                            )}
                        </div>
                    )}
                />
            </div>

            {/* Kecamatan */}
            <Controller
                name="district"
                control={control}
                render={({ field }) => (
                    <TijarahInput
                        {...field}
                        id="addr-district"
                        type="text"
                        label={t("district")}
                        placeholder={t("districtPlaceholder")}
                        isInvalid={!!errors.district}
                        errorMessage={errors.district?.message}
                    />
                )}
            />

            {/* Kota / Kabupaten */}
            <Controller
                name="city"
                control={control}
                render={({ field }) => (
                    <TijarahInput
                        {...field}
                        id="addr-city"
                        type="text"
                        label={t("city")}
                        placeholder={t("cityPlaceholder")}
                        isInvalid={!!errors.city}
                        errorMessage={errors.city?.message}
                        required
                    />
                )}
            />

            {/* Provinsi */}
            <Controller
                name="province"
                control={control}
                render={({ field }) => (
                    <TijarahInput
                        {...field}
                        id="addr-province"
                        type="text"
                        label={t("province")}
                        placeholder={t("provincePlaceholder")}
                        isInvalid={!!errors.province}
                        errorMessage={errors.province?.message}
                        required
                    />
                )}
            />

            {/* Kode Pos */}
            <Controller
                name="postalCode"
                control={control}
                render={({ field }) => (
                    <TijarahInput
                        {...field}
                        id="addr-postal"
                        type="text"
                        label={t("postalCode")}
                        placeholder={t("postalCodePlaceholder")}
                        isInvalid={!!errors.postalCode}
                        errorMessage={errors.postalCode?.message}
                        required
                    />
                )}
            />

            {/* Catatan Kurir */}
            <div className="sm:col-span-2">
                <Controller
                    name="notes"
                    control={control}
                    render={({ field }) => (
                        <TijarahInput
                            {...field}
                            id="addr-notes"
                            type="text"
                            label={t("notes")}
                            placeholder={t("notesPlaceholder")}
                            startContent={<Truck className="w-4 h-4 text-text-muted" />}
                        />
                    )}
                />
            </div>

            {/* Action Buttons */}
            <div className="sm:col-span-2 flex justify-end gap-2 mt-2 pt-3 border-t border-border-subtle">
                {onCancel && (
                    <TijarahButton
                        tijarahVariant="ghost"
                        size="sm"
                        type="button"
                        onClick={onCancel}
                    >
                        {tBtn("Cancel")}
                    </TijarahButton>
                )}
                <TijarahButton
                    tijarahVariant="primary"
                    size="sm"
                    type="submit"
                    isLoading={isLoading || isSubmitting}
                    className="font-bold"
                >
                    {tBtn("Submit")}
                </TijarahButton>
            </div>
        </Form>
    );
};
