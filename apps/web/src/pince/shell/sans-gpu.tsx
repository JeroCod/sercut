// Écran affiché quand le navigateur n'a ni WebGPU ni WebGL2 : le moteur d'OpenCut ne peut rien
// dessiner sans eux, et sans cet écran l'éditeur tombait sur une page blanche.
export function SansGpu() {
	return (
		<div className="bg-background flex h-screen w-screen items-center justify-center p-6">
			<div className="flex max-w-md flex-col gap-3 text-center" role="alert">
				<p className="text-base font-medium">
					Ce navigateur ne peut pas afficher le montage
				</p>
				<p className="text-muted-foreground text-sm">
					Le montage dessine chaque image avec la carte graphique, par WebGL2.
					Ici, WebGL2 est coupé ou absent.
				</p>
				<p className="text-muted-foreground text-sm">
					Ouvre le montage dans Chrome, ou réactive WebGL dans Firefox : tape
					about:config dans la barre d'adresse, puis mets webgl.disabled à
					false.
				</p>
				<a href="/" className="text-primary text-sm underline">
					Revenir à Générer
				</a>
			</div>
		</div>
	);
}
