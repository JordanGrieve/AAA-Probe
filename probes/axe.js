// Turns axe-core's combined result (axe.finishRun over every frame's axe.runPartial) into only
// what Probe reports: the rules that failed (violations) and the rules axe could not decide
// (incomplete), each with the elements involved. Passes and inapplicable rules are counted,
// not returned, to keep the payload small on big pages.
//
// Like contrast.js, this file is one function expression returning an API object. It is
// installed in the top frame only; AxeProbe.java walks the frames and calls axe directly there.
// Both run in Probe's own world in each frame (ProbeWorld.java), out of the page's scripts' reach.
() => {
  /** Longest HTML snippet kept per element; the selector identifies it, this only helps read it. */
  const MAX_HTML = 300;

  /**
   * axe writes an element's location as a list: one entry per frame, and inside a shadow root
   * an entry is itself a list. Joined here into one readable string.
   */
  function selectorOf(target) {
    return target
      .map((part) => (Array.isArray(part) ? part.join(' >>> ') : part))
      .join(' >>> frame >>> ');
  }

  /** What axe found wrong with this element, in its own words, one line per check. */
  function messagesOf(node) {
    return [...node.any, ...node.all, ...node.none]
      .map((check) => check.message)
      .filter((message) => typeof message === 'string' && message.length > 0);
  }

  function nodeOf(node) {
    const html = typeof node.html === 'string' ? node.html : '';
    return {
      selector: selectorOf(node.target),
      html: html.length > MAX_HTML ? html.slice(0, MAX_HTML) + '…' : html,
      impact: node.impact ?? null,
      messages: messagesOf(node),
    };
  }

  function ruleOf(result) {
    return {
      id: result.id,
      impact: result.impact ?? null,
      tags: result.tags,
      help: result.help,
      helpUrl: result.helpUrl,
      nodes: result.nodes.map(nodeOf),
    };
  }

  /**
   * @param partials every frame's axe.runPartial result, top frame first, in axe's frame order;
   *     null for a frame that could not be checked
   * @param options the same options each runPartial got (Java builds them; see AxeProbe)
   */
  async function finish({ partials, options }) {
    const results = await window.axe.finishRun(partials, options);
    const ran = [...results.passes, ...results.violations, ...results.incomplete, ...results.inapplicable];
    return {
      version: results.testEngine.version,
      rulesRun: ran.length,
      // Every rule that ran, whatever its outcome, with its tags: the report's coverage says
      // which rules ran for each WCAG criterion, read from these tags.
      ran: ran.map((result) => ({ id: result.id, tags: result.tags })),
      violations: results.violations.map(ruleOf),
      incomplete: results.incomplete.map(ruleOf),
      // Only the Java side knows which frames could not be checked; it fills this in.
      framesNotChecked: 0,
    };
  }

  return { finish };
}
