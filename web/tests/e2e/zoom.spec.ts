// Every page at 400% and 200% zoom, with very large text on a small phone, with text spaced out,
// and in a wide window (tests/fit.ts). The hosted scan's pages are in zoom-scan.spec.ts.
import { testFit } from "../fit";
import { PAGES } from "../pages";

testFit(PAGES);
