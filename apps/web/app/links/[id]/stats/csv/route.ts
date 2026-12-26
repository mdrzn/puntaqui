import { getLinkStats } from '@puntaqui/db';
import { getOwnWorkspace, requireSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const workspace = await getOwnWorkspace(session.user.id);
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const days = Number(new URL(request.url).searchParams.get('periodo'));
  if (days !== 7 && days !== 30 && days !== 90) return new Response(null, { status: 400 });
  const stats = await getLinkStats(
    { db: getDb(), actorUserId: session.user.id },
    { workspaceId: workspace.id, smartLinkId: id, days },
  );
  if (!stats.ok) return new Response(null, { status: 404 });
  const lines = ['Gruppo;Valore;Scansioni'];
  const { timeline, byDevice, byDestination, bySource } = stats.value;
  for (const { day, scans } of timeline) lines.push(['Giorno', day, scans].join(';'));
  for (const [group, values] of Object.entries({
    Dispositivo: byDevice,
    Destinazione: byDestination,
    Sorgente: bySource,
  })) {
    for (const { key, scans } of values) {
      const escaped = key
        .replace(/[\r\n\t]/g, ' ')
        .replace(/^\s*[=+@-]/, "'$&")
        .replaceAll('"', '""');
      lines.push([group, '"' + escaped + '"', scans].join(';'));
    }
  }
  return new Response('\uFEFF' + lines.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="puntaqui-' + days + '-giorni.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
}
