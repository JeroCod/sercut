import { redirect } from "next/navigation";

// pince : le montage s'ouvre sur la liste des projets, pas sur le site public d'OpenCut.
export default function Home() {
	redirect("/projects");
}
