// Cálculo de /rentabilidad (tradicional vs habitaciones). Lo comparten la
// calculadora web y el PDF, para que no puedan dar cifras distintas.

const IVA = 1.21;
const COM_A = 0.1;
const COM_B = 0.15;

export type EntradaComparativa = {
  N: number; Rv: number; Rh: number; Gf: number; Cw: number; Cl: number; Oc: number; Mt: number; Mh: number;
};

export function calcularComparativa(e: EntradaComparativa) {
  const N = Math.max(1, e.N);
  const { Rv, Rh, Gf, Cw, Cl } = e;
  const Ocn = Math.min(N, Math.max(1, e.Oc || N));
  const Mt = Math.min(12, Math.max(1, e.Mt));
  const Mh = Math.min(12, Math.max(1, e.Mh));

  const A_bruto = Rv;
  const A_com = Rv * COM_A * IVA;
  const A_neto = A_bruto - A_com;
  const A_anual = A_neto * Mt;

  const B_bruto = N * Rh * (Ocn / N);
  const B_com = B_bruto * COM_B * IVA;
  const B_serv = Cw + Cl;
  const B_neto = B_bruto - B_com - Gf - B_serv;
  const B_anual = B_neto * Mh;

  const C_bruto = N * Rh;
  const C_com = C_bruto * COM_B * IVA;
  const C_neto = C_bruto - C_com - Gf - B_serv;
  const C_anual = C_neto * Mh;

  const max = Math.max(A_anual, B_anual, C_anual, 1);
  const dB = A_anual > 0 ? ((B_anual - A_anual) / A_anual) * 100 : 0;
  const dC = A_anual > 0 ? ((C_anual - A_anual) / A_anual) * 100 : 0;

  return {
    N, Ocn, Mt, Mh, Rv, Rh, Gf, Cw, Cl,
    A_bruto, A_com, A_neto, A_anual,
    B_bruto, B_com, B_serv, B_neto, B_anual,
    C_anual,
    max, dB, dC,
  };
}

export type Comparativa = ReturnType<typeof calcularComparativa>;
