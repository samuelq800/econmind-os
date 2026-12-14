// Generated and non-identifying. These are the only three files the
// synthetic-pilot verifier can attest. Do not add real-world materials.
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII=';
const webm = 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwH/////////EU2bdKtNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEj7AEAAAAAAABoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAb0AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIClawElNrt1qcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QHc1lA4JCwgRC6gRCagQJVsIRVuYEBElTDZ9dzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3OyY8CLY8WIClawElNrt1pnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHgfQ7Z12OeBAKO8gQAAgLACAJ0BKhAAEAAARwiFhYiFhIgCAgJ1qgP4Agz9KAD+/00S//xYV/FhX8WFf/FhX/z8zu3F/OYAo5WBAH0AsQEABRCsABgAGFgv9AAIAAA=';
export function archiveSyntheticFiles() {
  return [
    ['activity-beta-synthetic.png', 'image/png', Buffer.from(png,'base64')],
    ['activity-beta-synthetic.webm', 'video/webm', Buffer.from(webm,'base64')],
    ['activity-beta-synthetic.txt', 'text/plain', Buffer.from('Synthetic EconMind OS Archive acceptance. No student data.\n')],
  ].map(([name,mimeType,buffer]) => ({name,mimeType,buffer}));
}
