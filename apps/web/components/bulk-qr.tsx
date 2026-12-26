'use client';
import { useExportFeedback } from '@/components/action-feedback';
import { useState } from 'react';
import { staticFile, downloadBlob } from '@/lib/static-qr';
import type { QrDesignState } from './qr-design-controls';

export function BulkQr({ design }: { design: QrDesignState }) {
  const { feedback, complete, clear } = useExportFeedback();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File>();
  const [format, setFormat] = useState<'svg' | 'png'>('svg');
  async function generate() {
    if (!file || busy) return;
    clear();
    setBusy(true);
    let row = 0;
    try {
      if (file.size > 500000) throw Error('Dimensione massima 500 KB.');
      const [{ default: Papa }, { zipSync }] = await Promise.all([
        import('papaparse'),
        import('fflate'),
      ]);
      const parsed = Papa.parse<string[]>(await file.text(), {
        skipEmptyLines: 'greedy',
        delimitersToGuess: [',', ';', '\t'],
      });
      const [header, ...rows] = parsed.data;
      if (
        parsed.errors.length ||
        header?.map((s) => s.trim().toLowerCase()).join(',') !== 'nome,url' ||
        rows.length < 1 ||
        rows.length > 100
      )
        throw Error('Usa le colonne nome,url e da 1 a 100 righe.');
      const files: Record<string, Uint8Array> = {};
      for (const values of rows) {
        row++;
        setStatus('Genero ' + row + ' di ' + rows.length);
        const [name, url] = values;
        if (values.length !== 2 || !name?.trim() || !url || !/^https?:\/\//i.test(url.trim()))
          throw Error();
        const filename =
          row + '-' + name.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 65) + '.' + format;
        const blob = await staticFile(new URL(url).href, design, format);
        files[filename] = new Uint8Array(await blob.arrayBuffer());
      }
      downloadBlob(
        new Blob([new Uint8Array(zipSync(files, { level: format === 'svg' ? 6 : 0 }))], {
          type: 'application/zip',
        }),
        'puntaqui.zip',
      );
      complete('Archivio ZIP pronto');
      setStatus(rows.length + ' QR pronti.');
    } catch (error) {
      setStatus(
        row
          ? 'Controlla la riga ' + (row + 1) + ' e la leggibilità del QR.'
          : error instanceof Error
            ? error.message
            : 'CSV non valido.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="form-card" id="csv">
      <summary>Genera più QR statici da CSV</summary>
      {feedback}
      <p>
        Da 1 a 100 indirizzi web, con lo stile scelto sopra. Il browser prepara un file ZIP sul tuo
        dispositivo.
      </p>
      <a
        download="esempio.csv"
        href="data:text/csv;charset=utf-8,nome%2Curl%0Amenu%2Chttps%3A%2F%2Fexample.com%2Fmenu"
      >
        Scarica un CSV di esempio
      </a>
      <div className="field-grid">
        <label className="field">
          File CSV
          <input
            disabled={busy}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              setFile(e.target.files?.[0]);
              setStatus('');
            }}
          />
        </label>
        <label className="field">
          Formato
          <select
            disabled={busy}
            value={format}
            onChange={(e) => setFormat(e.target.value === 'png' ? 'png' : 'svg')}
          >
            <option value="svg">SVG</option>
            <option value="png">PNG</option>
          </select>
        </label>
      </div>
      <button type="button" className="btn btn-accent" disabled={busy || !file} onClick={generate}>
        Scarica ZIP
      </button>
      <p role="status">{status}</p>
    </details>
  );
}
