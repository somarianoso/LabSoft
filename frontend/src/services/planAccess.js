// Indicação das categorias do plano para os cartões e as sugestões de upgrade.
import { useEffect, useState } from "react";
import { getCurrentSubscription, getPlans, readSession } from "./wellflix.js";

const cache = new Map();
export const invalidatePlanAccess = (token) => cache.delete(token);

async function loadAccess(token) {
  const [active, plans] = await Promise.all([
    getCurrentSubscription(token),
    getPlans().catch(() => []),
  ]);
  if (!active) return null;
  const current = plans.find((plan) => plan.codigo === active.codigo_plano || plan.id === active.codigo_plano);
  const allCategories = active.codigo_plano === "premium" || active.limite_categorias === null || current?.categoryLimit === null;
  const limit = active.limite_categorias ?? current?.categoryLimit ?? null;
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
 * `includes` aceita uma categoria ou uma lista de categorias. Retorna null quando
 * não há assinatura para consultar (visitante, atleta sem plano ou carregando).
 */
export function usePlanAccess() {
  const session = readSession();
  const token = session?.user?.roles?.includes("atleta") && session.role === "atleta" ? session.accessToken : null;
  const [access, setAccess] = useState(() => (token && cache.has(token) && !(cache.get(token) instanceof Promise) ? cache.get(token) : null));

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    if (!cache.has(token)) cache.set(token, loadAccess(token).catch(() => null));
    const pending = cache.get(token);
    Promise.resolve(pending).then((value) => {
      if (cache.get(token) === pending) cache.set(token, value);
      if (active) setAccess(value);
    });
    return () => { active = false; };
  }, [token]);

  const includes = (categories) => {
    if (!access) return null;
    if (access.categories === null) return true;
    const names = Array.isArray(categories) ? categories : [categories];
    return names.some((category) => access.categories.includes(category));
  };
  return { access, includes };
}

export function isNewVideo(video, days = 7) {
  const created = video?.createdAt ? new Date(video.createdAt).getTime() : NaN;
  return Number.isFinite(created) && Date.now() - created < days * 24 * 60 * 60 * 1000;
}
