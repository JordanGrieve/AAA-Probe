package dev.probe.browser;

/**
 * What we know about a page after loading it.
 *
 * <p>A {@code record} is a small immutable data class: Java writes the constructor,
 * the accessors ({@code title()}, {@code finalUrl()}), equals, hashCode and toString for you.
 * Close to a readonly TypeScript type with a constructor attached.
 *
 * @param finalUrl the URL after any redirects
 * @param title the document title, empty if the page has none
 */
public record LoadedPage(String finalUrl, String title) {}
