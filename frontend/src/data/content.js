import { Apple, Dumbbell, HeartPulse, ShieldCheck, Trophy } from "lucide-react";

export const img = {
  // Fotos tratadas por scripts/gerar_fotos.py.
  athlete: "/assets/capas/musculacao-1.webp",
  yoga: "/assets/capas/yoga-3.webp",
  food: "/assets/capas/nutricao-1.webp",
  coach: "/assets/profissionais/profissional-1.webp",
};
export const cats = [
  ["Musculação", Dumbbell],
  ["Yoga", HeartPulse],
  ["Basquete", Trophy],
  ["Nutrição", Apple],
  ["Recuperação", HeartPulse],
  ["Lesões", ShieldCheck],
];
export const consumptionCategories = cats.map(([name]) => name);
export const videos = [
  [
    "Hipertrofia inteligente: peito e tríceps",
    "Musculação",
    "32 min",
    img.athlete,
  ],
  ["Yoga para mobilidade do quadril", "Yoga", "24 min", img.yoga],
  ["Controle de bola para armadores", "Basquete", "18 min", img.athlete],
  ["Sono: o treino invisível", "Recuperação", "14 min", img.yoga],
  ["Proteína sem complicação", "Nutrição", "20 min", img.food],
  ["Prevenção de lesões no joelho", "Lesões", "27 min", img.coach],
];
export const professionals = [
  {
    name: "Dra. Lara Nunes",
    specialty: "Especialista esportiva",
    image: img.coach,
    categories: ["Basquete", "Lesões"],
  },
  {
    name: "Caio Mendes",
    specialty: "Força e condicionamento",
    image: img.athlete,
    categories: ["Musculação", "Yoga"],
  },
  {
    name: "Marina Lopes",
    specialty: "Nutrição esportiva",
    image: img.coach,
    categories: ["Nutrição", "Recuperação"],
  },
];
