"use client";

// The tab's name, for a page whose content changes after it opens (a scan's progress, then its
// report): the build can only name what it first shows (2.4.2).
import { useEffect } from "react";
import { SITE_NAME } from "@/lib/site";

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | ${SITE_NAME}`;
  }, [title]);
}
