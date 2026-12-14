"""Makale atıf tutarlılık denetimi (yayın öncesi).

Yapıştırılan bir makalenin metin-içi atıfları ile kaynakça listesini karşılaştırır:
- metinde atıf var ama kaynakçada yok (yetim atıf),
- kaynakçada var ama metinde hiç atıf yok (atıfsız kaynak),
- numara boşluğu / sırasız numaralama (numeric stilde),
- kaynakçada yinelenen girdi.

Bu, 'atıf gerçek mi' denetiminden (core/audit.py) FARKLIDIR — burada tutarlılık/biçim. Claude
yalnız çözümleme için; metinde olmayan sorun uydurmaz, atıf/kaynak icat etmez.
"""
from __future__ import annotations

import anthropic


class CiteChecker:
    def __init__(self, api_key: str, model: str):
        self.client = anthropic.Anthropic(api_key=api_key)
        self.model = model

    def run(self, text: str) -> dict:
        text = (text or "").strip()
        if not text:
            return {"style": "", "issues": [], "ok": True}
        text = text[:30000]
        system = (
            "You are a manuscript editor checking CITATION CONSISTENCY (not whether sources are real). "
            "Detect the in-text citation style (numeric like [1], (1), or superscript; or author-year "
            "like (Smith, 2020)). Then compare the in-text citations with the reference list at the end "
            "and report concrete issues: "
            "(1) 'orphan' — an in-text citation with no matching reference-list entry; "
            "(2) 'uncited' — a reference-list entry never cited in the text; "
            "(3) 'numbering' — for numeric style, gaps or out-of-order numbering; "
            "(4) 'duplicate' — a reference that appears twice in the list. "
            "Give 'in_text_count' and 'reference_count'. Base everything ONLY on the provided text; do "
            "NOT invent issues. If there is no reference list, set no_reference_list=true. Be specific "
            "in each issue's 'detail' (name the citation number or author)."
        )
        schema = {
            "type": "object",
            "properties": {
                "style": {"type": "string"},
                "in_text_count": {"type": "integer"},
                "reference_count": {"type": "integer"},
                "no_reference_list": {"type": "boolean"},
                "issues": {"type": "array", "items": {"type": "object", "properties": {
                    "type": {"type": "string", "enum": ["orphan", "uncited", "numbering", "duplicate", "other"]},
                    "detail": {"type": "string"},
                }, "required": ["type", "detail"]}},
            },
            "required": ["style", "issues"],
        }
        msg = self.client.messages.create(
            model=self.model, max_tokens=2000, system=system,
            messages=[{"role": "user", "content": "Check this manuscript:\n\n" + text}],
            tools=[{"name": "report", "description": "Return consistency findings.", "input_schema": schema}],
            tool_choice={"type": "tool", "name": "report"},
        )
        out = {}
        for b in msg.content:
            if b.type == "tool_use":
                out = b.input
                break
        issues = [{"type": i.get("type", "other"), "detail": (i.get("detail") or "").strip()}
                  for i in (out.get("issues") or []) if (i.get("detail") or "").strip()]
        return {
            "style": (out.get("style") or "").strip(),
            "in_text_count": out.get("in_text_count"),
            "reference_count": out.get("reference_count"),
            "no_reference_list": bool(out.get("no_reference_list")),
            "issues": issues,
            "ok": len(issues) == 0 and not out.get("no_reference_list"),
        }
