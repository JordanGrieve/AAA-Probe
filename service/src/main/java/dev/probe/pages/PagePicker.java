package dev.probe.pages;

import java.net.URI;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Picks the other pages a check scans from a list of a site's addresses (its sitemap, or its
 * menu's links), spread across the site's sections rather than the first few listed, which are
 * often one section's (a blog's posts, in date order).
 *
 * <p>A section is the first part of a page's path: {@code /blog/first-post/} is in "blog", and
 * {@code /about/} in "about". Pages at the top ({@code /}, {@code /?page_id=7}) share one
 * section. Each round takes one page from each section, the shallowest it has left, until enough
 * are picked. Sections whose shallowest page is nearest the top go first, then in the list's own
 * order.
 *
 * <p>Only pages on the same site as the starting page count: the same host, with or without
 * {@code www.}, on the same port. Files (a PDF, an image, another sitemap), addresses that aren't
 * http or https, repeats, and the starting page itself are skipped. This only chooses: whether an
 * address may be scanned at all is still {@code UrlGuard}'s to decide when it is queued.
 */
public final class PagePicker {

    /** File endings that are web pages; any other ending ({@code .pdf}, {@code .xml}) is a file. */
    private static final Set<String> PAGE_ENDINGS = Set.of("html", "htm", "php", "asp", "aspx", "jsp", "shtml");

    private PagePicker() {}

    /**
     * Up to {@code count} of {@code candidates}, as addresses without their {@code #fragment},
     * in the order they should be scanned.
     */
    public static List<URI> pick(URI start, List<String> candidates, int count) {
        if (count <= 0) {
            return List.of();
        }
        Site site = Site.of(start);
        if (site == null) {
            return List.of();
        }
        Set<String> seen = new HashSet<>();
        seen.add(site.keyOf(start));
        // A LinkedHashMap keeps sections in the order they first appear in the list.
        Map<String, List<Candidate>> sections = new LinkedHashMap<>();
        for (int i = 0; i < candidates.size(); i++) {
            Candidate candidate = Candidate.of(candidates.get(i), i, site);
            if (candidate != null && seen.add(candidate.key())) {
                sections.computeIfAbsent(candidate.section(), s -> new ArrayList<>()).add(candidate);
            }
        }
        List<List<Candidate>> ranked = new ArrayList<>(sections.values());
        for (List<Candidate> pages : ranked) {
            pages.sort(Candidate.SHALLOWEST_FIRST);
        }
        // Each list is sorted now, so its first page is the section's shallowest.
        ranked.sort(Comparator.comparing((List<Candidate> pages) -> pages.getFirst(), Candidate.SHALLOWEST_FIRST));

        List<URI> picked = new ArrayList<>();
        for (int round = 0; picked.size() < count; round++) {
            boolean any = false;
            for (List<Candidate> pages : ranked) {
                if (round < pages.size() && picked.size() < count) {
                    picked.add(pages.get(round).uri());
                    any = true;
                }
            }
            if (!any) {
                break;
            }
        }
        return List.copyOf(picked);
    }

    /** The starting page's site: its host without {@code www.}, and its port. */
    private record Site(String host, int port) {

        static Site of(URI uri) {
            String host = hostOf(uri);
            return host == null ? null : new Site(host, portOf(uri));
        }

        boolean contains(URI uri) {
            return host.equals(hostOf(uri)) && port == portOf(uri);
        }

        /** What makes two addresses the same page: the path without a closing slash, and the query. */
        String keyOf(URI uri) {
            String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
            if (path.length() > 1 && path.endsWith("/")) {
                path = path.substring(0, path.length() - 1);
            }
            return path + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
        }

        /** The host in lower case without a leading {@code www.}; null for anything but http or https. */
        private static String hostOf(URI uri) {
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!scheme.equals("http") && !scheme.equals("https") || uri.getHost() == null) {
                return null;
            }
            String host = uri.getHost().toLowerCase(Locale.ROOT);
            return host.startsWith("www.") ? host.substring(4) : host;
        }

        /** The port, with the scheme's own filled in when the address doesn't say. */
        private static int portOf(URI uri) {
            if (uri.getPort() != -1) {
                return uri.getPort();
            }
            return "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
        }
    }

    /** One address from the list that may be picked. */
    private record Candidate(URI uri, String key, String section, int depth, int index) {

        /** Nearest the top first; then the list's own order. */
        static final Comparator<Candidate> SHALLOWEST_FIRST = Comparator.comparingInt(Candidate::depth)
                .thenComparingInt(Candidate::index);

        /** The candidate at position {@code index} of the list, or null when it can't be picked. */
        static Candidate of(String address, int index, Site site) {
            URI uri;
            try {
                uri = URI.create(address.strip());
            } catch (IllegalArgumentException notAnAddress) {
                return null;
            }
            if (uri.getFragment() != null) {
                uri = URI.create(uri.toString().substring(0, uri.toString().indexOf('#')));
            }
            if (!site.contains(uri) || isFile(uri)) {
                return null;
            }
            List<String> parts = new ArrayList<>();
            for (String part : uri.getRawPath() == null ? new String[0] : uri.getRawPath().split("/")) {
                if (!part.isEmpty()) {
                    parts.add(part);
                }
            }
            String section = parts.isEmpty() ? "" : parts.getFirst().toLowerCase(Locale.ROOT);
            return new Candidate(uri, site.keyOf(uri), section, parts.size(), index);
        }

        /** Whether the last part of the path ends in a file type that isn't a web page. */
        private static boolean isFile(URI uri) {
            String path = uri.getRawPath() == null ? "" : uri.getRawPath();
            String last = path.substring(path.lastIndexOf('/') + 1);
            int dot = last.lastIndexOf('.');
            if (dot < 0) {
                return false;
            }
            return !PAGE_ENDINGS.contains(last.substring(dot + 1).toLowerCase(Locale.ROOT));
        }
    }
}
