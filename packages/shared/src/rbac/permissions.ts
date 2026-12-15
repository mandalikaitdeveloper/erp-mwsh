const CATALOG = {
  system: {
    settingsManage: { key: "system:settings:manage", description: "Kelola pengaturan sistem" },
    divisionManage: { key: "system:division:manage", description: "Kelola divisi" },
    positionManage: { key: "system:position:manage", description: "Kelola posisi & urutan rank" },
    roleManage: { key: "system:role:manage", description: "Kelola jabatan & hak akses" },
    accountAssign: { key: "system:account:assign", description: "Assign akun ke jabatan" },
    integrationRead: { key: "system:integration:read", description: "Lihat client & API key integrasi" },
    integrationManage: { key: "system:integration:manage", description: "Kelola client & API key integrasi" },
  },
  master: {
    unitRead: { key: "master:unit:read", description: "Lihat satuan unit" },
    unitCreate: { key: "master:unit:create", description: "Tambah satuan unit" },
    unitUpdate: { key: "master:unit:update", description: "Edit satuan unit" },
    unitDelete: { key: "master:unit:delete", description: "Hapus satuan unit" },
    chargeCategoryRead: { key: "master:charge_category:read", description: "Lihat jenis biaya PO" },
    chargeCategoryCreate: { key: "master:charge_category:create", description: "Tambah jenis biaya PO" },
    chargeCategoryUpdate: { key: "master:charge_category:update", description: "Edit jenis biaya PO" },
    chargeCategoryDelete: { key: "master:charge_category:delete", description: "Hapus jenis biaya PO" },
    exchangeRateRefresh: {
      key: "master:exchange_rate:refresh",
      description: "Force refresh kurs dari Bank Indonesia",
    },
    userRead: {
      key: "master:user:read",
      description: "Lihat daftar user (thin selector untuk form)",
    },
  },
  activityLog: {
    read: { key: "activity_log:read", description: "Lihat log aktivitas" },
    clean: { key: "activity_log:clean", description: "Bersihkan / hapus log aktivitas" },
  },
  supplier: {
    read: { key: "supplier:read", description: "Lihat data supplier" },
    create: { key: "supplier:create", description: "Tambah supplier baru" },
    update: { key: "supplier:update", description: "Edit data supplier" },
    delete: { key: "supplier:delete", description: "Hapus/soft-delete supplier" },
    restore: { key: "supplier:restore", description: "Restore supplier dari trash" },
    fragranceRead: { key: "supplier:fragrance:read", description: "Lihat data supplier fragrance" },
    fragranceCreate: { key: "supplier:fragrance:create", description: "Tambah supplier fragrance" },
    fragranceUpdate: { key: "supplier:fragrance:update", description: "Edit supplier fragrance" },
    fragranceDelete: { key: "supplier:fragrance:delete", description: "Hapus supplier fragrance" },
    fragranceRestore: {
      key: "supplier:fragrance:restore",
      description: "Restore supplier fragrance dari trash",
    },
  },
  inventory: {
    fgRead: { key: "inventory:fg:read", description: "Lihat data Finish Good" },
    fgWrite: { key: "inventory:fg:write", description: "Tambah/edit Finish Good" },
    fgDelete: { key: "inventory:fg:delete", description: "Hapus/restore Finish Good" },
    fgStockRead: { key: "inventory:fg-stock:read", description: "Lihat monitoring stok Finish Good" },
    fgStockWrite: { key: "inventory:fg-stock:write", description: "Import/adjust stok Finish Good" },
    fgStockReject: { key: "inventory:fg-stock:reject", description: "Catat reject stok Finish Good per lokasi" },
    fgStockReverseReject: { key: "inventory:fg-stock:reverse-reject", description: "Balik dokumen reject stok Finish Good" },
    stockConditionRead: { key: "inventory:stock-condition:read", description: "Lihat dokumen perubahan kondisi stok" },
    fgForecastRead: { key: "inventory:fg-forecast:read", description: "Lihat parameter forecast FG" },
    fgForecastWrite: { key: "inventory:fg-forecast:write", description: "Edit parameter forecast FG" },
    rmRead: { key: "inventory:rm:read", description: "Lihat data Raw Material" },
    rmWrite: { key: "inventory:rm:write", description: "Tambah/edit Raw Material" },
    rmDelete: { key: "inventory:rm:delete", description: "Hapus/restore Raw Material" },
    rmStockRead: { key: "inventory:rm-stock:read", description: "Lihat monitoring stok Raw Material" },
    rmStockWrite: { key: "inventory:rm-stock:write", description: "Import/adjust stok Raw Material" },
    rmForecastRead: { key: "inventory:rm-forecast:read", description: "Lihat parameter forecast RM" },
    rmForecastWrite: { key: "inventory:rm-forecast:write", description: "Edit parameter forecast RM" },
    fgIssuanceRead: { key: "inventory:fg-issuance:read", description: "Lihat data pengeluaran FG" },
    fgIssuanceWrite: { key: "inventory:fg-issuance:write", description: "Tambah/edit pengeluaran FG" },
    fgIssuanceLock: { key: "inventory:fg-issuance:lock", description: "Lock/unlock pengeluaran FG" },
    fgIssuanceExport: { key: "inventory:fg-issuance:export", description: "Export CSV pengeluaran FG" },
    issuanceChannelManage: { key: "inventory:issuance-channel:manage", description: "Kelola channel pengeluaran" },
    fgIssuanceImport: { key: "inventory:fg-issuance:import", description: "Import CSV pengeluaran FG" },
    rmIssuanceRead: { key: "inventory:rm-issuance:read", description: "Lihat data pengeluaran RM" },
    rmIssuanceWrite: { key: "inventory:rm-issuance:write", description: "Tambah/edit pengeluaran RM" },
    rmIssuanceLock: { key: "inventory:rm-issuance:lock", description: "Lock/unlock pengeluaran RM" },
    rmIssuanceExport: { key: "inventory:rm-issuance:export", description: "Export CSV pengeluaran RM" },
    rmIssuanceImport: { key: "inventory:rm-issuance:import", description: "Import CSV pengeluaran RM" },
  },
  item: {
    fgRead: { key: "item:fg:read", description: "Lihat data item Finish Good" },
    fgWrite: { key: "item:fg:write", description: "Tambah/edit/import item Finish Good" },
    fgDelete: { key: "item:fg:delete", description: "Hapus/restore item Finish Good" },
    rmRead: { key: "item:rm:read", description: "Lihat data item Raw Material" },
    rmWrite: { key: "item:rm:write", description: "Tambah/edit/import item Raw Material" },
    rmDelete: { key: "item:rm:delete", description: "Hapus/restore item Raw Material" },
    fgIssuanceRead: { key: "item:fg-issuance:read", description: "Lihat data pengeluaran item FG" },
    fgIssuanceWrite: { key: "item:fg-issuance:write", description: "Tambah/edit pengeluaran item FG" },
    fgIssuanceLock: { key: "item:fg-issuance:lock", description: "Lock/unlock pengeluaran item FG" },
    fgIssuanceExport: { key: "item:fg-issuance:export", description: "Export CSV pengeluaran item FG" },
    fgIssuanceImport: { key: "item:fg-issuance:import", description: "Import CSV pengeluaran item FG" },
    rmIssuanceRead: { key: "item:rm-issuance:read", description: "Lihat data pengeluaran item RM" },
    rmIssuanceWrite: { key: "item:rm-issuance:write", description: "Tambah/edit pengeluaran item RM" },
    rmIssuanceLock: { key: "item:rm-issuance:lock", description: "Lock/unlock pengeluaran item RM" },
    rmIssuanceExport: { key: "item:rm-issuance:export", description: "Export CSV pengeluaran item RM" },
    rmIssuanceImport: { key: "item:rm-issuance:import", description: "Import CSV pengeluaran item RM" },
  },
  forecast: {
    read: { key: "forecast:read", description: "Lihat data forecast FG" },
    run: { key: "forecast:run", description: "Jalankan forecast engine" },
    adjust: { key: "forecast:adjust", description: "Override manual forecast & safety ratio per FG" },
    finalize: { key: "forecast:finalize", description: "Finalize/lock periode forecast, reset periode" },
    unfinalize: { key: "forecast:unfinalize", description: "Unfinalize periode forecast FG agar bisa di-update / run ulang" },
    settingsManage: { key: "forecast:settings", description: "Kelola pengaturan, grouping, dan growth forecast" },
    horizonSettings: { key: "forecast:horizon-settings", description: "Atur horizon Forecast FG (berlaku untuk semua user)" },
    acuanManage: { key: "forecast:acuan-manage", description: "Kelola persentase ACUAN forecast" },
    edarManage: { key: "forecast:edar-manage", description: "Kelola persentase EDAR forecast" },
    historyClear: { key: "forecast:history-clear", description: "Bersihkan riwayat konfigurasi forecast" },
  },
  forecastRm: {
    read: { key: "forecast:rm:read", description: "Lihat data forecast RM" },
    run: { key: "forecast:rm:run", description: "Jalankan forecast engine RM" },
    adjust: { key: "forecast:rm:adjust", description: "Override manual forecast & safety ratio per RM" },
    finalize: { key: "forecast:rm:finalize", description: "Finalize/lock periode forecast RM, reset periode" },
    unfinalize: { key: "forecast:rm:unfinalize", description: "Unfinalize periode forecast RM agar bisa di-update / run ulang" },
    workOrderWrite: { key: "forecast:rm:workorder-write", description: "Buat, edit, dan reset Work Order RM" },
    horizonSettings: { key: "forecast:rm:horizon-settings", description: "Atur horizon kebutuhan & Open PO rekomendasi RM per kategori (berlaku untuk semua user)" },
    anchorGroups: { key: "forecast:rm:anchor-groups", description: "Kelola grup anchor RM: kertas tester, konversi, yield" },
    buffer: { key: "forecast:rm:buffer", description: "Kelola buffer forecast RM (tambah, ubah, aktifkan, hapus)" },
  },
  forecastRecipe: {
    read:  { key: "forecast:recipe:read",  description: "Lihat resep (BOM) FG→RM" },
    write: { key: "forecast:recipe:write", description: "Kelola resep (BOM) FG→RM" },
  },
  production: {
    recipeRead: { key: "production:recipe:read", description: "Lihat resep (BOM) produksi dan detail bahan" },
    recipeWrite: { key: "production:recipe:write", description: "Kelola resep (BOM) produksi: simpan, hapus, dan import" },
  },
  prodev: {
    read: { key: "prodev:read", description: "Lihat Proyeksi New Launching, forecast, dan rekomendasi RM Prodev" },
    manage: { key: "prodev:manage", description: "Kelola Proyeksi New Launching: grup, BOM, forecast, dan Work Order draft" },
    finish: { key: "prodev:finish", description: "Selesaikan Proyeksi New Launching (FG menjadi ACTIVE)" },
  },
  warehouse: {
    read: { key: "warehouse:read", description: "Lihat data gudang" },
    create: { key: "warehouse:create", description: "Tambah gudang" },
    update: { key: "warehouse:update", description: "Edit gudang" },
    delete: { key: "warehouse:delete", description: "Soft-delete / clean gudang" },
    restore: { key: "warehouse:restore", description: "Restore gudang dari trash" },
    stockRead: { key: "warehouse:stock:read", description: "Lihat stok FG dan RM per gudang" },
    opnameRead: { key: "warehouse:opname:read", description: "Lihat Stock Opname gudang" },
    opnameWrite: { key: "warehouse:opname:write", description: "Rencanakan dan hitung Stock Opname gudang" },
    opnameApprove: { key: "warehouse:opname:approve", description: "Setujui atau kembalikan Stock Opname gudang" },
    opnameTolerance: { key: "warehouse:opname:tolerance", description: "Ubah toleransi selisih Stock Opname gudang" },
    transferRead: { key: "warehouse:transfer:read", description: "Lihat dan cetak transfer stok antar gudang", group: "Gudang — Transfer Stok" },
    transferWrite: { key: "warehouse:transfer:write", description: "Buat, ubah, ajukan, dan batalkan draft transfer stok", group: "Gudang — Transfer Stok" },
    transferPrepare: { key: "warehouse:transfer:prepare", description: "Isi jumlah barang yang disiapkan dan ajukan untuk persetujuan kirim", group: "Gudang — Transfer Stok" },
    transferApproveSend: { key: "warehouse:transfer:approve-send", description: "Setujui atau tolak jumlah barang yang disiapkan sebelum kirim", group: "Gudang — Transfer Stok" },
    transferSend: { key: "warehouse:transfer:send", description: "Kirim barang transfer dan konfirmasi barang retur", group: "Gudang — Transfer Stok" },
    transferReceive: { key: "warehouse:transfer:receive", description: "Catat pemeriksaan penerimaan serta retur atau kehilangan selisih", group: "Gudang — Transfer Stok" },
    transferApproveReceive: { key: "warehouse:transfer:approve-receive", description: "Setujui atau tolak pemeriksaan penerimaan", group: "Gudang — Transfer Stok" },
    transferApproveLoss: { key: "warehouse:transfer:approve-loss", description: "Setujui atau tolak barang hilang pada selisih transfer", group: "Gudang — Transfer Stok" },
    itemStockFgRead: { key: "warehouse:item-stock:fg:read", description: "Lihat stok FG item per gudang", group: "Gudang — Stok Item" },
    itemStockFgWrite: { key: "warehouse:item-stock:fg:write", description: "Sesuaikan dan impor saldo awal stok FG item", group: "Gudang — Stok Item" },
    itemStockFgReject: { key: "warehouse:item-stock:fg:reject", description: "Catat reject stok FG item per gudang", group: "Gudang — Stok Item" },
    itemStockFgReverseReject: { key: "warehouse:item-stock:fg:reverse-reject", description: "Balik dokumen kondisi dan retur outlet FG item", group: "Gudang — Stok Item" },
    itemStockFgReturn: { key: "warehouse:item-stock:fg:return", description: "Pindah kondisi FG item: Good ke Return, Return ke Reject", group: "Gudang — Stok Item" },
    itemStockFgOutletReturn: { key: "warehouse:item-stock:fg:outlet-return", description: "Terima retur outlet ke Gudang Return", group: "Gudang — Stok Item" },
    itemStockFgDispose: { key: "warehouse:item-stock:fg:dispose", description: "Buat, ubah, dan batalkan pemusnahan Gudang Reject", group: "Gudang — Stok Item" },
    itemStockFgApproveDispose: { key: "warehouse:item-stock:fg:approve-dispose", description: "Setujui pemusnahan Gudang Reject", group: "Gudang — Stok Item" },
    itemStockRmRead: { key: "warehouse:item-stock:rm:read", description: "Lihat stok RM item per gudang", group: "Gudang — Stok Item" },
    itemStockRmWrite: { key: "warehouse:item-stock:rm:write", description: "Sesuaikan dan impor saldo awal stok RM item", group: "Gudang — Stok Item" },
    // S4-2c RM disposal at the QC Warehouse (po-qc-items BR47).
    itemStockRmDispose: { key: "warehouse:item-stock:rm:dispose", description: "Buat, ubah, dan batalkan pemusnahan RM item di Gudang QC", group: "Gudang — Stok Item" },
    itemStockRmApproveDispose: { key: "warehouse:item-stock:rm:approve-dispose", description: "Setujui pemusnahan RM item di Gudang QC", group: "Gudang — Stok Item" },
  },
  outlet: {
    read: { key: "outlet:read", description: "Lihat data outlet" },
    create: { key: "outlet:create", description: "Tambah outlet" },
    update: { key: "outlet:update", description: "Edit outlet" },
    delete: { key: "outlet:delete", description: "Soft-delete / clean outlet" },
    restore: { key: "outlet:restore", description: "Restore outlet dari trash" },
    salesRead: { key: "outlet:sales:read", description: "Lihat data penjualan outlet (Sales)" },
    bardatRead: { key: "outlet:bardat:read", description: "Lihat data barang datang outlet (BARDAT)" },
    salesUpload: { key: "outlet:sales:upload", description: "Upload data penjualan outlet (Sales)" },
    bardatUpload: { key: "outlet:bardat:upload", description: "Upload data BARDAT outlet" },
    stockRead: { key: "outlet:stock:read", description: "Lihat stok FG per outlet" },
    itemStockRead: { key: "outlet:item-stock:read", description: "Lihat stok item FG di outlet", group: "Outlet — Stok Item" },
    itemStockWrite: { key: "outlet:item-stock:write", description: "Adjust stok item FG di outlet", group: "Outlet — Stok Item" },
    itemStockReturn: { key: "outlet:item-stock:return", description: "Pindah Good ke Return di outlet dan balik dokumennya", group: "Outlet — Stok Item" },
    itemStockTransfer: { key: "outlet:item-stock:transfer", description: "Buat dan kirim retur outlet, terima kiriman di outlet", group: "Outlet — Stok Item" },
    itemStockSalesImport: { key: "outlet:item-stock:sales-import", description: "Impor penjualan harian outlet dan batalkan impornya", group: "Outlet — Stok Item" },
  },
  purchase: {
    fragranceRead: { key: "purchase:po:fragrance:read", description: "Lihat Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceWrite: { key: "purchase:po:fragrance:write", description: "Buat dan edit draft Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceDelete: { key: "purchase:po:fragrance:delete", description: "Hapus draft Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceOrder: { key: "purchase:po:fragrance:order", description: "Order dan cancel Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceAmend: { key: "purchase:po:fragrance:amend", description: "Ubah PO terbit fragrance", group: "Purchase Order — Fragrance" },
    fragrancePublish: { key: "purchase:po:fragrance:publish", description: "Terbitkan PO tanpa approval fragrance", group: "Purchase Order — Fragrance" },
    fragranceApprove: { key: "purchase:po:fragrance:approve", description: "Approve atau minta koreksi Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceReceive: { key: "purchase:po:fragrance:receive", description: "Catat penerimaan Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceReverse: { key: "purchase:po:fragrance:reverse", description: "Reverse penerimaan Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragrancePay: { key: "purchase:po:fragrance:pay", description: "Bayar termin Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    fragranceCandidateApprove: { key: "purchase:po:fragrance:candidate-approve", description: "Approve Work Order kandidat RM fragrance", group: "Purchase Order — Fragrance" },
    fragranceCandidateCorrection: { key: "purchase:po:fragrance:candidate-correction", description: "Isi dan edit usulan koreksi kandidat RM fragrance", group: "Purchase Order — Fragrance" },
    importRead: { key: "purchase:po:import:read", description: "Lihat Purchase Order import", group: "Purchase Order — Import" },
    importWrite: { key: "purchase:po:import:write", description: "Buat dan edit draft Purchase Order import", group: "Purchase Order — Import" },
    importDelete: { key: "purchase:po:import:delete", description: "Hapus draft Purchase Order import", group: "Purchase Order — Import" },
    importOrder: { key: "purchase:po:import:order", description: "Order dan cancel Purchase Order import", group: "Purchase Order — Import" },
    importAmend: { key: "purchase:po:import:amend", description: "Ubah PO terbit import", group: "Purchase Order — Import" },
    importPublish: { key: "purchase:po:import:publish", description: "Terbitkan PO tanpa approval import", group: "Purchase Order — Import" },
    importApprove: { key: "purchase:po:import:approve", description: "Approve atau minta koreksi Purchase Order import", group: "Purchase Order — Import" },
    importReceive: { key: "purchase:po:import:receive", description: "Catat penerimaan Purchase Order import", group: "Purchase Order — Import" },
    importReverse: { key: "purchase:po:import:reverse", description: "Reverse penerimaan Purchase Order import", group: "Purchase Order — Import" },
    importPay: { key: "purchase:po:import:pay", description: "Bayar termin Purchase Order import", group: "Purchase Order — Import" },
    importCandidateApprove: { key: "purchase:po:import:candidate-approve", description: "Approve Work Order kandidat RM import", group: "Purchase Order — Import" },
    importCandidateCorrection: { key: "purchase:po:import:candidate-correction", description: "Isi dan edit usulan koreksi kandidat RM import", group: "Purchase Order — Import" },
    localRead: { key: "purchase:po:local:read", description: "Lihat Purchase Order local", group: "Purchase Order — Local" },
    localWrite: { key: "purchase:po:local:write", description: "Buat dan edit draft Purchase Order local", group: "Purchase Order — Local" },
    localDelete: { key: "purchase:po:local:delete", description: "Hapus draft Purchase Order local", group: "Purchase Order — Local" },
    localOrder: { key: "purchase:po:local:order", description: "Order dan cancel Purchase Order local", group: "Purchase Order — Local" },
    localAmend: { key: "purchase:po:local:amend", description: "Ubah PO terbit local", group: "Purchase Order — Local" },
    localPublish: { key: "purchase:po:local:publish", description: "Terbitkan PO tanpa approval local", group: "Purchase Order — Local" },
    localApprove: { key: "purchase:po:local:approve", description: "Approve atau minta koreksi Purchase Order local", group: "Purchase Order — Local" },
    localReceive: { key: "purchase:po:local:receive", description: "Catat penerimaan Purchase Order local", group: "Purchase Order — Local" },
    localReverse: { key: "purchase:po:local:reverse", description: "Reverse penerimaan Purchase Order local", group: "Purchase Order — Local" },
    localPay: { key: "purchase:po:local:pay", description: "Bayar termin Purchase Order local", group: "Purchase Order — Local" },
    fragranceDocument: { key: "purchase:po:fragrance:document", description: "Unggah dan hapus dokumen termin Purchase Order fragrance", group: "Purchase Order — Fragrance" },
    importDocument: { key: "purchase:po:import:document", description: "Unggah dan hapus dokumen termin Purchase Order import", group: "Purchase Order — Import" },
    localDocument: { key: "purchase:po:local:document", description: "Unggah dan hapus dokumen termin Purchase Order local", group: "Purchase Order — Local" },
    localCandidateApprove: { key: "purchase:po:local:candidate-approve", description: "Approve Work Order kandidat RM local", group: "Purchase Order — Local" },
    localCandidateCorrection: { key: "purchase:po:local:candidate-correction", description: "Isi dan edit usulan koreksi kandidat RM local", group: "Purchase Order — Local" },
    // Tracking needs one of these keys plus at least one PO category read key; the category key sets the scope.
    trackingRead: { key: "purchase:tracking:read", description: "Lihat PO Tracking Purchase Order", group: "Purchase Order — PO Tracking" },
    trackingWrite: { key: "purchase:tracking:write", description: "Catat produksi dan pengiriman PO Tracking Purchase Order", group: "Purchase Order — PO Tracking" },
  },
  // QC access that shows PO references also needs the Purchase category key (read, receive, or reverse).
  // Non-system users get these keys through Role (Jabatan) permissions; no Divisi/Posisi name is hard-coded.
  qc: {
    incomingRead: { key: "qc:incoming:read", description: "Lihat Incoming QC dan lot", group: "QC — Incoming" },
    incomingCreate: { key: "qc:incoming:create", description: "Catat dan ubah kedatangan dari PO", group: "QC — Incoming" },
    incomingReceive: { key: "qc:incoming:receive", description: "Terima fisik kedatangan ke gudang QC", group: "QC — Incoming" },
    incomingCount: { key: "qc:incoming:count", description: "Catat hitung kuantitas lot", group: "QC — Incoming" },
    incomingDecide: { key: "qc:incoming:decide", description: "Tetapkan jumlah GOOD dan REJECT lot", group: "QC — Incoming" },
    incomingCorrect: { key: "qc:incoming:correct", description: "Koreksi penerimaan, hitung, atau keputusan lot", group: "QC — Incoming" },
    incomingCancel: { key: "qc:incoming:cancel", description: "Batalkan kedatangan sebelum diterima", group: "QC — Incoming" },
    incomingSamplingChoose: { key: "qc:incoming:sampling-choose", description: "Pilih standar sampling selain default saat keputusan lot", group: "QC — Incoming" },
    issueRead: { key: "qc:issue:read", description: "Lihat Goods Issue dan pinjaman QC", group: "QC — Goods Issue" },
    issueWrite: { key: "qc:issue:write", description: "Catat pengeluaran permanen atau pinjaman", group: "QC — Goods Issue" },
    issueReturn: { key: "qc:issue:return", description: "Catat pengembalian pinjaman", group: "QC — Goods Issue" },
    issueSettle: { key: "qc:issue:settle", description: "Selesaikan sisa pinjaman sebagai pemakaian", group: "QC — Goods Issue" },
    issueReverse: { key: "qc:issue:reverse", description: "Balik pengeluaran, pengembalian, atau penyelesaian", group: "QC — Goods Issue" },
    // S4-2c release "Lepas ke Good" (BR48). The route also checks the PO category key (S05).
    issueRelease: { key: "qc:issue:release", description: "Lepas stok REJECT pinjaman kembali ke GOOD", group: "QC — Goods Issue" },
    // S4-2 Penyerahan (po-qc-items api.md → Permission keys (S4-2)). Each route also checks the PO category key (S05).
    penyerahanRead: { key: "qc:penyerahan:read", description: "Lihat Penyerahan QC ke gudang utama", group: "QC — Penyerahan" },
    penyerahanSubmit: { key: "qc:penyerahan:submit", description: "Ajukan Penyerahan QC ke gudang utama", group: "QC — Penyerahan" },
    penyerahanReverse: { key: "qc:penyerahan:reverse", description: "Balik Penyerahan QC", group: "QC — Penyerahan" },
    samplingStandardRead: { key: "qc:sampling-standard:read", description: "Lihat versi standar sampling", group: "QC — Standar Sampling" },
    samplingStandardWrite: { key: "qc:sampling-standard:write", description: "Buat, ubah, dan hapus draft standar sampling", group: "QC — Standar Sampling" },
    samplingStandardPublish: { key: "qc:sampling-standard:publish", description: "Terbitkan, jadikan default, arsipkan, dan pulihkan versi standar sampling", group: "QC — Standar Sampling" },
  },
  user: {
    read: { key: "user:read", description: "Lihat daftar & detail user" },
    create: { key: "user:create", description: "Tambah user baru" },
    update: {
      key: "user:update",
      description: "Edit profil, posisi, status, reset password, suspend user",
    },
    delete: { key: "user:delete", description: "Hapus permanen user" },
  },
} as const;

type Catalog = typeof CATALOG;

type FlattenGroup<G> = { [L in keyof G]: G[L] extends { key: infer K } ? K : never };
type Flatten<C> = { [M in keyof C]: FlattenGroup<C[M]> };

function flattenCatalog<C extends Record<string, Record<string, { key: string; group?: string }>>>(
  catalog: C,
): Flatten<C> {
  return Object.fromEntries(
    Object.entries(catalog).map(([group, leaves]) => [
      group,
      Object.fromEntries(Object.entries(leaves).map(([leaf, v]) => [leaf, (v as { key: string }).key])),
    ]),
  ) as Flatten<C>;
}

export const PERMISSIONS: Flatten<Catalog> = flattenCatalog(CATALOG);

export type PermissionKey = {
  [M in keyof Catalog]: {
    [L in keyof Catalog[M]]: Catalog[M][L] extends { key: infer K } ? K : never;
  }[keyof Catalog[M]];
}[keyof Catalog];

export function getAllPermissions(): Array<{ key: string; description: string; module: string; group?: string }> {
  return Object.entries(CATALOG).flatMap(([module, leaves]) =>
    Object.values(leaves).map((v) => ({
      key: v.key,
      description: v.description,
      module,
      ...("group" in v ? { group: v.group } : {}),
    })),
  );
}

export function isValidPermissionKey(key: string): key is PermissionKey {
  return getAllPermissions().some((p) => p.key === key);
}

export function getAllPermissionKeys(): PermissionKey[] {
  return getAllPermissions().map((p) => p.key as PermissionKey);
}
