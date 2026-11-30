// Quais categorias o plano do atleta inclui (ideia do protótipo de streaming).
// Usa só rotas que já existem no serviço de conta: GET /api/assinaturas e
// GET /api/planos. É uma indicação visual: quem decide o acesso é o backend.
import { useEffect, useState } from "react";
import { apiRequest } from "./api.js";
import { getPlans, readSession } from "./wellflix.js";

const cache = new Map();

async function loadAccess(token) {
  const [history, plans] = await Promise.all([
    apiRequest("account", "/api/assinaturas", { token }),
    getPlans().catch(() => []),
  ]);
  const active = (history || []).find((item) => ["ativa", "pendente_pagamento"].includes(item.situacao));
  if (!active) return null;
  const current = plans.find((plan) => plan.codigo === active.codigo_plano || plan.id === active.codigo_plano);
  const allCategories = active.codigo_plano === "premium" || current?.categoryLimit === null;
  const limit = current?.categoryLimit ?? null;
  // Próximo plano que libera mais categorias, para mostrar a diferença de preço.
  const upgrade = plans
    .filter((plan) => plan.preco_mensal_centavos > (active.preco_mensal_centavos ?? 0)
      && (plan.categoryLimit === null || plan.categoryLimit > (limit ?? 0)))
    .sort((a, b) => a.preco_mensal_centavos - b.preco_mensal_centavos)[0] || null;
  return {
    planName: active.nome_plano,
    categories: allCategories ? null : (active.categorias || []).map((category) => category.nome),
    upgrade: upgrade && {
      plan: upgrade,
      name: upgrade.name,
      difference: ((upgrade.preco_mensal_centavos - (active.preco_mensal_centavos ?? 0)) / 100)
        .toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
    },
  };
}

/**
 * Devolve `{ access, includes }`. `includes(categoria)` é true/false para um atleta
 * com assinatura ativa e null quando não há o que mostrar (visitante, sem plano).
 */
export function usePlanAccess() {
  const session = readSession();
  const token = session?.user?.roles?.includes("atleta") && session.role === "atleta" ? session.accessToken : null;
  const [access, setAccess] = useState(() => (token && cache.has(token) && !(cache.get(token) instanceof Promise) ? cache.get(token) : null));

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    if (!cache.has(token)) cache.set(token, loadAccess(token).catch(() => null));
    Promise.resolve(cache.get(token)).then((value) => {
      cache.set(token, value);
      if (active) setAccess(value);
    });
    return () => { active = false; };
  }, [token]);

  const includes = (category) => {
    if (!access) return null;
    if (access.categories === null) return true;
    return access.categories.includes(category);
  };
  return { access, includes };
}

export function isNewVideo(video, days = 7) {
  const created = video?.createdAt ? new Date(video.createdAt).getTime() : NaN;
  return Number.isFinite(created) && Date.now() - created < days * 24 * 60 * 60 * 1000;
}
