CREATE INDEX IF NOT EXISTS "FaceCluster_embedding_hnsw_idx"
  ON "FaceCluster" USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);