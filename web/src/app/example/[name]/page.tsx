import type { Metadata } from "next";
import { ExampleReport } from "@/components/ExampleReport";
import { EXAMPLE_NAMES, examplePage } from "@/lib/example";
import { NOT_INDEXED } from "@/lib/site";

// One page per bundled example (/example/audit/ and so on), written out at build time. Each
// shows a different part of the viewer, so CI's Probe run checks them all.
export function generateStaticParams() {
  return EXAMPLE_NAMES.map((name) => ({ name }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const { name } = await params;
  return { title: `Example accessibility report (${name})`, robots: NOT_INDEXED };
}

export default async function ExamplePage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return <ExampleReport page={examplePage(name)} />;
}
