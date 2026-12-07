const form = document.querySelector('#caption-form');
const serviceField = document.querySelector('#service');
const caption = document.querySelector('#caption');
const copyButton = document.querySelector('#copy');
const status = document.querySelector('#status');

const tones = {
  warm: {
    headline: service => `Que tal reservar um tempinho para você? ✨\n\nHoje quero te convidar a conhecer: ${service}.`,
    callToAction: 'Me chama no direct para conversar e combinar seu horário. 💌',
  },
  elegant: {
    headline: service => `Em destaque no estúdio: ${service}.\n\nUm momento de cuidado para incluir na sua rotina.`,
    callToAction: 'Consulte os horários disponíveis por mensagem direta.',
  },
  casual: {
    headline: service => `Bora marcar aquele momento de autocuidado? 💖\n\nO assunto de hoje é: ${service}!`,
    callToAction: 'Manda um oi no direct e vamos ver um horário para você!',
  },
};

function updateCopyButton() {
  copyButton.disabled = !caption.value.trim();
  status.textContent = '';
}

serviceField.addEventListener('input', () => serviceField.setCustomValidity(''));
caption.addEventListener('input', updateCopyButton);

form.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(form);
  const service = fields.get('service').trim();
  const details = fields.get('details').trim();
  const tone = tones[fields.get('tone')];

  if (!service) {
    serviceField.setCustomValidity('Informe o que você quer divulgar.');
    serviceField.reportValidity();
    return;
  }

  caption.value = [tone.headline(service), details, tone.callToAction, '#Beleza #Autocuidado'].filter(Boolean).join('\n\n');
  updateCopyButton();
  caption.focus();
  status.textContent = 'Legenda pronta para revisar e copiar.';
});

copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(caption.value);
    status.textContent = 'Legenda copiada!';
  } catch {
    caption.focus();
    caption.select();
    status.textContent = 'Texto selecionado. Use o comando de copiar do seu dispositivo.';
  }
});
