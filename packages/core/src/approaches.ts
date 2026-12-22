export type ApproachId = 1 | 2 | 3 | 4 | 5 | 6;

export interface Approach {
  id: ApproachId;
  label: string;
  minSec: number;
  maxSec: number;
  brief: string;
}

export const APPROACHES: Approach[] = [
  {
    id: 1,
    label: "Gancho + educativo",
    minSec: 30,
    maxSec: 45,
    brief:
      "Abre con la frase más sorprendente o polémica como gancho en los primeros 2 segundos. Después enseña una idea clara en pasos cortos. Cierra invitando a seguir para aprender más.",
  },
  {
    id: 2,
    label: "Storytelling",
    minSec: 40,
    maxSec: 60,
    brief:
      "Cuenta una historia personal con inicio, conflicto y cambio. Prioriza momentos emocionales y frases en primera persona. El gancho plantea el conflicto. Cierra con la lección y una invitación a comentar.",
  },
  {
    id: 3,
    label: "Consejos rápidos",
    minSec: 20,
    maxSec: 35,
    brief:
      "Extrae de 3 a 5 consejos prácticos y concretos, uno tras otro, sin introducciones largas. El gancho promete el número de consejos. Cierra pidiendo que lo guarden.",
  },
  {
    id: 4,
    label: "Comercial",
    minSec: 30,
    maxSec: 45,
    brief:
      "Enfócate en el problema de la audiencia, la solución, los beneficios y la prueba. Usa los momentos donde se menciona un producto, servicio u oferta. Cierra con un llamado a comprar o escribir por mensaje.",
  },
  {
    id: 5,
    label: "Frases destacadas",
    minSec: 25,
    maxSec: 40,
    brief:
      "Une las frases más potentes y citables en un ritmo rápido, con cortes frecuentes y zooms en las palabras clave. El gancho es la frase más fuerte. Cierra invitando a compartir.",
  },
  {
    id: 6,
    label: "Viral",
    minSec: 20,
    maxSec: 40,
    brief:
      "Construye alrededor de una pregunta, una curiosidad o un dato inesperado que provoque comentarios. El gancho es una pregunta directa a la audiencia. Cierra pidiendo su opinión en comentarios.",
  },
];

export const approachById = (id: number): Approach | undefined => APPROACHES.find((a) => a.id === id);
