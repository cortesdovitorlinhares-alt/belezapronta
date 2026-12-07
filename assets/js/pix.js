/*
 * BelezaPronta — Pix "copia e cola" (BR Code estático, padrão do Banco Central).
 *
 * CONFIGURAÇÃO: preencha os três campos abaixo para ativar o Pix.
 *   PIX_KEY   sua chave Pix: CPF/CNPJ só com dígitos, e-mail, celular no
 *             formato +5585999999999, ou chave aleatória.
 *   PIX_NAME  nome do recebedor, igual ao da conta (até 25 letras).
 *   PIX_CITY  cidade do recebedor (até 15 letras).
 * Enquanto PIX_KEY estiver vazio, a página de contratação mostra um aviso
 * em vez do código. A chave Pix não é segredo: ela aparece para quem paga.
 *
 * O código é gerado no navegador. Nenhum dado é enviado a servidores, e o
 * pagamento cai direto na sua conta. Não há confirmação automática: a
 * cliente envia o comprovante pelo WhatsApp.
 */
(function () {
  "use strict";

  var PIX_KEY = "";   // vazio = Pix ainda não configurado
  var PIX_NAME = "";  // ex.: "Vitor Linhares"
  var PIX_CITY = "";  // ex.: "Fortaleza"

  // Campo EMV: ID (2 dígitos) + tamanho (2 dígitos) + valor
  function field(id, value) {
    var len = String(value.length);
    return id + (len.length < 2 ? "0" + len : len) + value;
  }

  // Remove acentos e caracteres fora do padrão, como os bancos esperam.
  function clean(text, max) {
    return String(text || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9 .\-]/g, "")
      .trim().slice(0, max);
  }

  // CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF)
  function crc16(text) {
    var crc = 0xffff;
    for (var i = 0; i < text.length; i++) {
      crc ^= text.charCodeAt(i) << 8;
      for (var b = 0; b < 8; b++) {
        crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) : (crc << 1);
        crc &= 0xffff;
      }
    }
    return ("0000" + crc.toString(16).toUpperCase()).slice(-4);
  }

  /*
   * Monta o código. opts: { key, name, city, amount (número, opcional),
   * txid (até 25 letras/dígitos, opcional) }
   */
  function payload(opts) {
    var account = field("00", "br.gov.bcb.pix") + field("01", String(opts.key).trim());
    var txid = String(opts.txid || "***").replace(/[^A-Za-z0-9*]/g, "").slice(0, 25) || "***";
    var out = field("00", "01") +
      field("26", account) +
      field("52", "0000") +
      field("53", "986");
    if (opts.amount) out += field("54", Number(opts.amount).toFixed(2));
    out += field("58", "BR") +
      field("59", clean(opts.name, 25)) +
      field("60", clean(opts.city, 15)) +
      field("62", field("05", txid)) +
      "6304";
    return out + crc16(out);
  }

  window.BelezaPix = {
    configured: Boolean(PIX_KEY && PIX_NAME && PIX_CITY),
    key: PIX_KEY,
    name: PIX_NAME,
    payload: payload,
    // Código já com a chave, o nome e a cidade configurados acima.
    forAmount: function (amount, txid) {
      return payload({ key: PIX_KEY, name: PIX_NAME, city: PIX_CITY, amount: amount, txid: txid });
    }
  };
})();
