/** Results-mail copy, shared by the mail itself and the landing-page preview. */
export const resultsSubject = (jpaName: string) =>
	`Neue Ergebnisse: ${jpaName}`;

export const resultsSentence = <T>(jpaName: T) =>
	["Das ", jpaName, " hat neue Examensergebnisse veröffentlicht."] as const;
