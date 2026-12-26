import { notFound } from 'next/navigation';
import Link from 'next/link';
import { loadEnv } from '@puntaqui/config';
import { SiteHeader, SiteFooter } from '@/components/site';
import { getSession } from '@/lib/auth';
import { CreateLinkWorkspace } from '@/components/create-link-workspace';
import { tools, ToolLinks } from '@/components/tool-links';
type Props = { params: Promise<{ strumento: string }> };
async function getTool({ params }: Props) {
  const { strumento } = await params;
  return tools.find((tool) => tool.slug === strumento) ?? notFound();
}
export async function generateMetadata(props: Props) {
  const tool = await getTool(props);
  return {
    title: tool.title,
    description: tool.intro,
    alternates: { canonical: '/' + tool.slug },
    openGraph: { title: tool.title, description: tool.intro, url: '/' + tool.slug },
  };
}
export default async function ToolPage(props: Props) {
  const tool = await getTool(props);
  const session = await getSession();
  const smart = 'smart' in tool;
  return (
    <>
      <SiteHeader creator />
      <CreateLinkWorkspace
        heading={tool.title}
        intro={tool.intro}
        initialType={tool.type}
        host={loadEnv().premiumRedirectHost}
        loggedIn={!!session}
        authenticated={!!session && smart}
        preferSmart={smart}
        modelLink={'model' in tool ? '/links/new?modello=ristorante' : undefined}
      />
      <section className="shell band">
        <h2>{tool.tip}</h2>
        <p>{tool.detail}</p>
        <Link href="/gratuito">Funzioni e limiti</Link>
        <ToolLinks />
      </section>
      <SiteFooter />
    </>
  );
}
