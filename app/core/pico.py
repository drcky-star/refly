"""PICO klinik soru oluşturucu.

Popülasyon / Girişim / Karşılaştırma / Sonuç alanlarını, eşanlamlılarla zenginleştirilmiş
tek bir etkili arama sorgusuna çevirir (Claude). Çıktı, mevcut çok-kaynaklı aramaya beslenir.
Uydurma yok: yalnız kullanıcının verdiği öğelerden sorgu kurar.
"""
from __future__ import annotations

import anthropic


class Pico:
    def __init__(self, api_key: str, model: str):
        self.client = anthropic.Anthropic(api_key=api_key)
        self.model = model

    def build_query(self, p: str, i: str, c: str, o: str) -> dict:
        parts = [("Population", p), ("Intervention", i), ("Comparison", c), ("Outcome", o)]
        given = "\n".join(f"{k}: {v.strip()}" for k, v in parts if (v or "").strip())
        if not given:
            return {"query": "", "rationale": ""}
        system = (
            "You are a medical research librarian. Turn the given PICO elements into ONE effective "
            "literature search query string. Combine the key concepts with AND; within a concept, "
            "group common synonyms with OR and parentheses. Keep it concise and database-agnostic "
            "(no MeSH tags). Also give a one-sentence rationale. Use ONLY the provided elements — do "
            "not invent a population, drug or outcome that wasn't given. Omit any empty element."
        )
        schema = {
            "type": "object",
            "properties": {"query": {"type": "string"}, "rationale": {"type": "string"}},
            "required": ["query"],
        }
        try:
            msg = self.client.messages.create(
                model=self.model, max_tokens=500, system=system,
                messages=[{"role": "user", "content": "PICO elements:\n" + given}],
                tools=[{"name": "return_query", "description": "Return the search query.",
                        "input_schema": schema}],
                tool_choice={"type": "tool", "name": "return_query"},
            )
            for b in msg.content:
                if b.type == "tool_use":
                    return {"query": (b.input.get("query") or "").strip(),
                            "rationale": (b.input.get("rationale") or "").strip()}
        except Exception:
            pass
        # Claude yoksa/başarısızsa: basit AND birleşimi
        q = " AND ".join(f"({v.strip()})" for _, v in parts if (v or "").strip())
        return {"query": q, "rationale": ""}
