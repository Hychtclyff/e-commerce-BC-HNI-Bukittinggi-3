import type { DriveStep } from "driver.js";

export type CustomerTourKey =
  | "landing"
  | "login"
  | "profile"
  | "shop"
  | "product_detail"
  | "cart_sheet"
  | "checkout_shipping"
  | "checkout_payment"
  | "order_detail";

export function getCustomerTourSteps(key: CustomerTourKey, isEn: boolean): DriveStep[] {
  switch (key) {
    case "landing":
      return [
        {
          element: '[data-tour="landing-hero-cta"]',
          popover: {
            title: isEn ? "1. Explore Official HNI Products" : "1. Jelajahi Produk Resmi HNI",
            description: isEn
              ? "Start shopping authentic halal herbal products with transparent Consumer & Agent pricing."
              : "Mulai belanja produk herba halal resmi dengan harga Konsumen & Agen yang transparan.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="nav-shop"]',
          popover: {
            title: isEn ? "2. Product Catalog" : "2. Etalase Belanja",
            description: isEn
              ? "Browse all available warehouse stock, filter categories, and add items to your cart."
              : "Lihat seluruh stok gudang riil, filter kategori, dan masukkan produk ke keranjang.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="nav-auth"]',
          popover: {
            title: isEn ? "3. Login / Account" : "3. Masuk / Akun Anda",
            description: isEn
              ? "Sign in to sync your HNI Member ID, save delivery addresses, and track your orders."
              : "Masuk untuk sinkronisasi ID Member HNI, menyimpan alamat, dan memantau pesanan Anda.",
            side: "bottom",
          },
        },
      ];

    case "login":
      return [
        {
          element: '[data-tour="login-form"]',
          popover: {
            title: isEn ? "Sign In to Your Account" : "Masuk ke Akun Tijarah",
            description: isEn
              ? "Enter your registered email and password, or use Google sign-in to access Agent pricing and order tracking."
              : "Masukkan email dan kata sandi terdaftar, atau gunakan Google untuk mengakses harga Agen dan pelacakan pesanan.",
            side: "top",
          },
        },
        {
          element: '[data-tour="login-register-link"]',
          popover: {
            title: isEn ? "New Customer?" : "Pelanggan Baru?",
            description: isEn
              ? "Create a new account in seconds and link your HNI ID in your Profile later."
              : "Buat akun baru dengan cepat dan tautkan ID HNI Anda nanti di halaman Profil.",
            side: "top",
          },
        },
      ];

    case "profile":
      return [
        {
          element: '[data-tour="profile-tabs"]',
          popover: {
            title: isEn ? "1. Profile Navigation" : "1. Navigasi Profil Anda",
            description: isEn
              ? "Switch between HNI Member Sync, Saved Addresses, Order Tracking, and B2B Credit."
              : "Berpindah antara Sinkronisasi Member HNI, Alamat Tersimpan, Daftar Pesanan, dan Kasbon.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="profile-tabs-mobile"]',
          popover: {
            title: isEn ? "1. Profile Navigation" : "1. Navigasi Profil Anda",
            description: isEn
              ? "Swipe horizontally to switch between HNI Member Sync, Saved Addresses, Order Tracking, and Account Settings."
              : "Geser ke samping untuk berpindah antara Sinkronisasi Member HNI, Alamat Tersimpan, Daftar Pesanan, dan Pengaturan.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="profile-tab-hni"]',
          popover: {
            title: isEn ? "2. HNI / HSIS Member Sync" : "2. Sinkronisasi Member HNI / HSIS",
            description: isEn
              ? "Verify your HNI Member ID to unlock official Agent pricing and automatic TP point recording."
              : "Verifikasi ID Member HNI Anda untuk mendapatkan harga Agen resmi & pencatatan Poin TP otomatis.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="profile-tab-address"]',
          popover: {
            title: isEn ? "3. Delivery Addresses" : "3. Daftar Alamat Pengiriman",
            description: isEn
              ? "Save complete addresses with postal codes and pin location so Biteship & Travel rates calculate accurately."
              : "Simpan alamat lengkap beserta kode pos dan pin lokasi agar ongkir Biteship & Travel dihitung akurat.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="profile-tab-orders"]',
          popover: {
            title: isEn ? "4. My Orders & Confirmation" : "4. Daftar Pesanan & Konfirmasi",
            description: isEn
              ? "Monitor real-time delivery status and confirm order completion once your package arrives."
              : "Pantau status pengiriman real-time dan konfirmasi pesanan selesai saat paket tiba.",
            side: "bottom",
          },
        },
      ];

    case "shop":
      return [
        {
          element: '[data-tour="shop-catalog"]',
          popover: {
            title: isEn ? "1. Browse & Add Products" : "1. Pilih Produk dari Katalog",
            description: isEn
              ? "Search products, filter categories, compare Consumer & Agent prices, or click a product card to view full details."
              : "Cari produk, filter kategori, lihat harga Konsumen & Agen, atau klik produk untuk melihat detail lengkapnya.",
            side: "top",
          },
        },
        {
          element: '[data-tour="shop-cart-bar"]',
          popover: {
            title: isEn ? "2. Cart Summary & Drawer" : "2. Ringkasan & Sheet Keranjang",
            description: isEn
              ? "Click View Cart to open the cart sheet drawer, adjust quantities, or proceed directly to Checkout."
              : "Klik Buka Keranjang untuk membuka sheet keranjang, atur jumlah item, atau lanjut langsung ke Checkout.",
            side: "bottom",
          },
        },
      ];

    case "product_detail":
      return [
        {
          element: '[data-tour="product-price-badge"]',
          popover: {
            title: isEn ? "1. Product Price & TP Points" : "1. Informasi Harga & Poin TP",
            description: isEn
              ? "Check Consumer or verified HNI Agent pricing, available warehouse stock, and official TP points."
              : "Cek harga Konsumen atau Harga Agen HNI terverifikasi, stok gudang tersedia, serta alokasi Poin TP resmi.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="product-qty-actions"]',
          popover: {
            title: isEn ? "2. Add to Cart or Buy Now" : "2. Masukkan Keranjang atau Beli",
            description: isEn
              ? "Set your purchase quantity, add to Cart Sheet, or click Buy Now to go straight to Checkout."
              : "Atur jumlah beli, masukkan ke Sheet Keranjang, atau klik Beli Sekarang untuk langsung menuju Checkout.",
            side: "top",
          },
        },
      ];

    case "cart_sheet":
      return [
        {
          element: '[data-tour="cart-sheet-panel"]',
          popover: {
            title: isEn ? "1. Review Cart Items" : "1. Periksa Daftar Keranjang",
            description: isEn
              ? "Adjust item quantities, remove unwanted items, and review your subtotal & TP points inside this sheet."
              : "Ubah jumlah produk, hapus item yang tidak diperlukan, dan cek subtotal serta Poin TP pada sheet ini.",
            side: "left",
          },
        },
        {
          element: '[data-tour="cart-sheet-checkout"]',
          popover: {
            title: isEn ? "2. Proceed to Checkout" : "2. Lanjut ke Checkout",
            description: isEn
              ? "Click Proceed to Checkout to choose your delivery address, courier (Biteship / Travel), and payment method."
              : "Klik Lanjut ke Checkout untuk memilih alamat, kurir (Biteship / Travel), dan metode pembayaran.",
            side: "top",
          },
        },
      ];

    case "checkout_shipping":
      return [
        {
          element: '[data-tour="checkout-fulfillment"]',
          popover: {
            title: isEn ? "1. Delivery or Store Pickup" : "1. Diantar atau Ambil di Toko",
            description: isEn
              ? "Choose Courier/Travel delivery to your address or free self-pickup at BC 3 Bukittinggi."
              : "Pilih pengiriman Kurir/Travel ke alamat Anda atau ambil langsung di Outlet BC 3 Bukittinggi.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="checkout-address"]',
          popover: {
            title: isEn ? "2. Select or Add Address" : "2. Pilih atau Tambah Alamat",
            description: isEn
              ? "Select a saved address or add a new one with postal code to unlock live Biteship shipping rates."
              : "Pilih alamat tersimpan atau tambah alamat baru lengkap dengan kode pos untuk memunculkan tarif Biteship.",
            side: "top",
          },
        },
        {
          element: '[data-tour="checkout-couriers"]',
          popover: {
            title: isEn ? "3. Travel Pool vs Biteship Couriers" : "3. Travel Langganan vs Kurir Biteship",
            description: isEn
              ? "Pick BC Partner Travel (drop-off at regional pool) or national/instant Biteship couriers with real-time pricing."
              : "Pilih Travel Langganan BC (antar ke pool daerah) atau kurir Biteship dengan tarif dinamis real-time.",
            side: "top",
          },
        },
      ];

    case "checkout_payment":
      return [
        {
          element: '[data-tour="checkout-payment-methods"]',
          popover: {
            title: isEn ? "1. Choose Payment Method" : "1. Pilih Metode Pembayaran",
            description: isEn
              ? "Pay instantly via QRIS, Virtual Account (BCA, BSI, BRI, Mandiri, etc.), E-Wallet, or Agent B2B Credit."
              : "Bayar instan via QRIS, Virtual Account (BCA, BSI, BRI, Mandiri, dll.), E-Wallet, atau Kasbon Agen.",
            side: "top",
          },
        },
        {
          element: '[data-tour="checkout-summary"]',
          popover: {
            title: isEn ? "2. Voucher & Place Order" : "2. Voucher & Buat Pesanan",
            description: isEn
              ? "Apply available vouchers, review your final total including shipping, then click Place Order."
              : "Gunakan voucher yang tersedia, cek ringkasan total termasuk ongkir, lalu klik Buat Pesanan.",
            side: "left",
          },
        },
      ];

    case "order_detail":
      return [
        {
          element: '[data-tour="order-tracking-card"]',
          popover: {
            title: isEn ? "1. Real-Time Shipment Tracking" : "1. Pelacakan Pengiriman Real-Time",
            description: isEn
              ? "Track live courier progress from pickup until delivery. Status syncs automatically via webhook & page reload."
              : "Pantau progres kurir secara langsung dari penjemputan hingga tiba. Status sinkron otomatis via webhook & reload.",
            side: "bottom",
          },
        },
        {
          element: '[data-tour="order-qr-receipt"]',
          popover: {
            title: isEn ? "2. Receipt QR Confirmation" : "2. Scan QR Resi Konfirmasi",
            description: isEn
              ? "When your package arrives, scan the QR code on the receipt to mark your order as received immediately."
              : "Saat paket tiba, scan QR Code pada resi ini untuk langsung menandai pesanan telah diterima.",
            side: "top",
          },
        },
        {
          element: '[data-tour="order-complete-btn"]',
          popover: {
            title: isEn ? "3. Complete Order" : "3. Selesaikan Pesanan",
            description: isEn
              ? "Once the courier status is Delivered, click Complete Order to finalize your transaction."
              : "Setelah status kurir Delivered, klik Selesaikan Pesanan untuk menuntaskan transaksi Anda.",
            side: "bottom",
          },
        },
      ];
  }
}
