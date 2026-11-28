export const formatarDinheiro = (valor: number | string): string => {
  const num = typeof valor === 'string' ? parseFloat(valor.replace(/\./g, '').replace(',', '.')) : valor;
  if (isNaN(num)) return 'R$ 0,00';
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

/**
 * Aplica máscara de moeda BRL (ex: "16,81" ou "1.250,50").
 * Aceita número decimal direto (ex: 16.81) ou valor digitado pelo usuário.
 */
export const aplicarMascaraDinheiro = (valor: string | number | null | undefined): string => {
  if (valor === '' || valor === null || valor === undefined) return '';

  if (typeof valor === 'number') {
    if (isNaN(valor) || valor === 0) return '';
    return valor.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // Se for string, remove qualquer caractere que não seja dígito numérico
  const apenasDigitos = valor.toString().replace(/\D/g, '');
  if (!apenasDigitos) return '';

  // Limita a 11 dígitos para segurança e prevenção de overflow (até R$ 999.999.999,99)
  const digitosTruncados = apenasDigitos.slice(0, 11);
  const numeroCentavos = parseInt(digitosTruncados, 10);

  if (isNaN(numeroCentavos) || numeroCentavos === 0) return '';

  return (numeroCentavos / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

/**
 * Converte valor formatado em moeda BRL de volta para número float.
 */
export const desmascararDinheiro = (valor: string | number | null | undefined): number => {
  if (valor === '' || valor === null || valor === undefined) return 0;
  if (typeof valor === 'number') return isNaN(valor) ? 0 : valor;
  const limpo = valor.toString().replace(/\./g, '').replace(',', '.');
  const num = parseFloat(limpo);
  return isNaN(num) ? 0 : num;
};

/**
 * Aplica máscara de número inteiro com separador de milhar (ex: "1.000").
 */
export const aplicarMascaraInteiro = (valor: string | number | null | undefined): string => {
  if (valor === '' || valor === null || valor === undefined) return '';
  const apenasDigitos = valor.toString().replace(/\D/g, '');
  if (!apenasDigitos) return '';
  const num = parseInt(apenasDigitos.slice(0, 9), 10);
  if (isNaN(num)) return '';
  return num.toLocaleString('pt-BR');
};

/**
 * Converte valor inteiro com pontuação de volta para number.
 */
export const desmascararInteiro = (valor: string | number | null | undefined): number => {
  if (valor === '' || valor === null || valor === undefined) return 0;
  if (typeof valor === 'number') return isNaN(valor) ? 0 : Math.round(valor);
  const apenasDigitos = valor.toString().replace(/\D/g, '');
  const num = parseInt(apenasDigitos, 10);
  return isNaN(num) ? 0 : num;
};
