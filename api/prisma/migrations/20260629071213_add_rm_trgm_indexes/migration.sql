    CREATE EXTENSION IF NOT EXISTS pg_trgm;
  
    -- Buat indeks GIN Trigram untuk kolom name dan barcode pada tabel raw_materials             
    CREATE INDEX IF NOT EXISTS "raw_materials_name_trgm" ON "raw_materials" USING GIN (name      
  gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "raw_materials_barcode_trgm" ON "raw_materials" USING GIN (barcode
  gin_trgm_ops);