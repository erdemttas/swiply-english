export async function syncCatalog(pool, catalog) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const upsertCatalog = await client.query(`INSERT INTO catalogs(category, unit, word_count, complete, source_key, payload, synced_at)
      VALUES($1,$2,$3,$4,$5,$6,NOW())
      ON CONFLICT(category,unit) DO UPDATE SET word_count=EXCLUDED.word_count, complete=EXCLUDED.complete, source_key=EXCLUDED.source_key, payload=EXCLUDED.payload, synced_at=NOW()
      RETURNING id`, [catalog.category, String(catalog.unit), Number(catalog.word_count || catalog.words.length), Boolean(catalog.complete), catalog.sourceKey || '', catalog]);
    const catalogId = upsertCatalog.rows[0].id;
    await client.query('DELETE FROM words WHERE catalog_id=$1', [catalogId]);
    for (const [position, word] of catalog.words.entries()) {
      const wordResult = await client.query(`INSERT INTO words(catalog_id,word_key,word,turkish,part_of_speech,position,payload)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [catalogId, String(word.slug || word.word || position), word.word || '', word.turkish || '', word.type || word.part_of_speech || '', position, word]);
      for (const [clipIndex, clip] of (Array.isArray(word.clips) ? word.clips : []).entries()) {
        if (!clip?.video_url) continue;
        await client.query(`INSERT INTO videos(word_id,clip_key,video_url,captions_url,title,start_seconds,end_seconds,payload)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [wordResult.rows[0].id, String(clip.clip_id || clipIndex), clip.video_url, clip.captions_url || null, clip.title || '', Number(clip.start || 0), Number(clip.end || 0), clip]);
      }
    }
    await client.query('COMMIT');
    return catalogId;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
