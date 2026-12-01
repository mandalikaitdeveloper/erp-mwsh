// Safety Stock hint of the RM list: Master RM (T1) and Recommendation (T2) share this text (rm-model-safety).

export const RM_SAFETY_HINT_DESCRIPTION =
    "Aturan ini berlaku saat FG Forecast aktif untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor. Bagian safety M1 adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run. Tanpa baris Safety Stock FC, bagian ini 0. Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0. Bagian itu, dibulatkan ke unit FG, menjadi safety FG. Pada bulan lain, safety FG memakai Safety Stock FC bulan itu. Kasus lain memakai aturan yang sudah ada. Bahan anchor juga menambah sisa safety anggota grup setelah cakupan stok dan suplai, dalam satuan stok.";
