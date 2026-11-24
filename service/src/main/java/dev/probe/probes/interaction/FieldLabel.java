package dev.probe.probes.interaction;

/**
 * A form field whose visible label is not part of its accessible name (WCAG 2.5.3, Label in
 * Name): someone using voice control says the label they see, and the field doesn't answer.
 *
 * @param label the label's text as drawn on screen
 * @param name the field's accessible name, from Chromium's accessibility tree
 * @param longLabel the label is long (more than eight words), so it may not be the words people
 *     would say; a person should judge it
 */
public record FieldLabel(String selector, String html, String label, String name, String role, boolean longLabel) {}
