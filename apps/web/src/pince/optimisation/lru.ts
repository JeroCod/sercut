/**
 * Mémoire bornée sur une `Map` (ordre d'insertion = ordre de service) : `prendre` remet
 * l'entrée en dernier, `ranger` retire les plus anciennes au-delà du plafond.
 */
export function prendre<K, V>(m: Map<K, V>, cle: K): V | undefined {
	const v = m.get(cle);
	if (v !== undefined) {
		m.delete(cle);
		m.set(cle, v);
	}
	return v;
}

export function ranger<K, V>(m: Map<K, V>, cle: K, valeur: V, plafond: number): void {
	m.delete(cle);
	m.set(cle, valeur);
	while (m.size > plafond) {
		const premiere = m.keys().next();
		if (premiere.done) break;
		m.delete(premiere.value);
	}
}
