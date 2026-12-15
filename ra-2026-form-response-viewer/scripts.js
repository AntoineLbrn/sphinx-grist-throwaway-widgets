
const $ = (id) => document.getElementById(id);

function hasValue(v) {
  return v !== null && v !== undefined && v !== "";
}

function clean(value) {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object" && value !== null) return "";
  return String(value ?? "");
}

function addField(parent, label, value) {
  if (!hasValue(value)) return;

  const field = document.createElement("div");
  field.className = "field";

  const title = document.createElement("div");
  title.className = "field-label";
  title.textContent = label;

  const content = document.createElement("div");
  content.className = "field-value";
  content.textContent = clean(value);

  field.append(title, content);
  parent.appendChild(field);
}

function addSection(parent, title, fields) {
  const section = document.createElement("section");
  section.className = "section";

  const heading = document.createElement("h2");
  heading.className = "section-title";
  heading.textContent = title;
  section.appendChild(heading);

  fields.forEach(([label, key]) => {
    addField(section, label, currentRecord[key]);
  });

  if (section.querySelector(".field")) {
    parent.appendChild(section);
  }
}

function addSubsection(parent, title, fields) {
  const subsection = document.createElement("div");
  subsection.className = "subsection";

  const heading = document.createElement("h3");
  heading.className = "subsection-title";
  heading.textContent = title;
  subsection.appendChild(heading);

  fields.forEach(([label, key]) => {
    addField(subsection, label, currentRecord[key]);
  });

  if (subsection.querySelector(".field")) {
    parent.appendChild(subsection);
  }
}

function addMetrics(parent, title, fields) {
  const values = fields.filter(([label, key]) =>
    hasValue(currentRecord[key])
  );

  if (!values.length) return;

  const group = document.createElement("div");

  const heading = document.createElement("h3");
  heading.className = "subsection-title";
  heading.textContent = title;
  group.appendChild(heading);

  const grid = document.createElement("div");
  grid.className = "metrics";

  values.forEach(([label, key]) => {
    const card = document.createElement("div");
    card.className = "metric";

    const name = document.createElement("div");
    name.className = "metric-label";
    name.textContent = label;

    const value = document.createElement("div");
    value.className = "metric-value";
    value.textContent = clean(currentRecord[key]);

    card.append(name, value);
    grid.appendChild(card);
  });

  group.appendChild(grid);
  parent.appendChild(group);
}

let currentRecord = {};

const sections = [
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "1. Activités et résultats obtenus dans l'année",
    groups: [
      {
        title: "Synopsis scientifique",
        fields: [
          ["Synopsis du programme", "synopsis_scientifique"]
        ]
      },
      {
        title: "1.1 · Volet scientifique",
        fields: [
          ["Principaux résultats, activités et travaux publiés",
           "Principaux_resultats_activites_et_travaux_publies_obtenus_par_la_recherche"],
          ["Avancées dans la compréhension des grandes questions",
           "avancees_du_programme_dans_la_comprehension_des_grandes_questions_"],
          ["Méthodes de recherche et animation scientifique",
           "methodes_de_recherche_et_d_animation_scientifique_mises_en_uvre_"]
        ]
      },
      {
        title: "1.2 · Volet sociétal",
        fields: [
          ["Actions d'appui aux politiques publiques",
           "Actions_d_appui_aux_politiques_publiques"],
          ["Diffusion vers les sphères décisionnelles",
           "Actions_de_diffusion_des_resultats_scientifiques_vers_les_spheres_decisionnelles"],
          ["Diffusion vers les citoyens et le grand public",
           "Actions_de_diffusion_vers_les_citoyens_et_grand_public"],
          ["Actions de formation continue",
           "actions_de_formation_continue_ou_formations_courtes_proposees_a_destination_des_administrations_ou_des_entreprises_"]
        ]
      },
      {
        title: "1.3 · Données et outils mis en place",
        fields: [
          ["Collecte, traitement et mise à disposition",
           "activites_suivies_en_matiere_de_collecte_traitement_et_mise_a_disposition"],
          ["Public visé",
           "public_vise_au_sein_du_consortium_et_au_dela"],
          ["Outils, bases de données et mutualisations",
           "outils_existants_utilises_comme_les_outils_developpes_en_propre_et_de_meme_les_bases_de_donnees_utilisees_ou_construites_indiquer_les_mutualisations_operees_"]
        ]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "2. Trajectoire, pilotage et perspectives",
    groups: [
      {
        title: "2.1 · Trajectoire du programme",
        fields: [
          ["État d'avancement et perspectives", "Trajectoire_du_programme_"]
        ]
      },
      {
        title: "2.2 · Pilotage et suivi",
        fields: [["Pilotage et suivi", "Pilotage_et_suivi"]]
      },
      {
        title: "2.3 · Activités économiques",
        fields: [["Activités économiques", "activites_economiques"]]
      },
      {
        title: "2.4 · Réseau des projets de recherche en SHS",
        fields: [["Réseau et collaborations", "Reseau_des_Projets_de_recherche_en_SHS"]]
      },
      {
        title: "2.5 · Pistes de pérennisation",
        fields: [["Pérennisation à 3 ans", "Pistes_de_perennisation_d_ici_l_evaluation_a_3_ans"]]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "3. Effets transformants du programme",
    groups: [
      {
        title: "Effets transformants",
        fields: [
          ["Effets transformants du programme et du projet SPHINX",
           "Effets_transformants_du_programme_et_plus_largement_du_projet_SPHINX_"],
          ["Rôle des partenaires et parties prenantes",
           "Role_des_partenaires_et_des_parties_prenantes_"]
        ]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "4. Impact et attractivité du projet",
    groups: [
      {
        title: "4.1 · Rayonnement européen et international",
        fields: [
          ["Rayonnement du programme",
           "Rayonnement_du_programme_aux_niveaux_europeen_et_international_"]
        ]
      },
      {
        title: "4.2 · Impacts scientifiques",
        fields: [["Impacts scientifiques", "impacts_scientifiques"]]
      },
      {
        title: "4.3 · Impacts sociétaux",
        fields: [
          ["Impacts socio-culturels", "Impacts_socio_culturels_"],
          ["Impacts socio-économiques", "Impacts_socio_economiques"],
          ["Impacts environnementaux", "Impacts_environnementaux"],
          ["Impacts sanitaires et sociaux", "Impacts_sanitaires_et_sociaux"]
        ]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "5. Moyens humains",
    groups: [
      {
        title: "Organisation et ressources humaines",
        fields: [["Moyens humains", "moyens_humains"]]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "6. Travaux majeurs issus du programme",
    groups: [
      {
        title: "Liste des 2 à 3 travaux majeurs",
        fields: [
          ["Travaux réalisés et/ou publiés",
           "LISTE_DES_2_ou_3_TRAVAUX_MAJEURS_ISSUS_DU_PROGRAMME_REALISES_"]
        ]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "7. Autres financements France 2030",
    groups: [
      {
        title: "Articulation des financements",
        fields: [
          ["Autres financements France 2030",
           "ARTICULATION_DU_PROJET_AVEC_D_AUTRES_FINANCEMENTS_FRANCE_2030_"]
        ]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "8. Jalons du programme · Feuille de route 2027–2029",
    groups: [
      {
        title: "Jalons et échéances",
        fields: [
          ["Feuille de route 2027–2029",
           "JALONS_DU_PROGRAMME_FEUILLE_DE_ROUTE_2027_2029_"]
        ]
      }
    ]
  },
  {
    volet: "VOLET 1 · COMPTE RENDU SCIENTIFIQUE",
    title: "Commentaires libres",
    groups: [
      {
        title: "Observations complémentaires",
        fields: [["Commentaires", "COMMENTAIRES_LIBRES"]]
      }
    ]
  }
];

function renderReport(record) {
  currentRecord = record || {};
  const root = $("report-content");
  root.replaceChildren();

  $("author").textContent = "";

  // Auteur : affichage si la référence est déjà développée
  const author = currentRecord.auteur;
  if (author && typeof author === "object") {
    $("author").textContent =
      [author.firstname, author.lastname].filter(Boolean).join(" ") +
      (author.email ? " · " + author.email : "");
  }

  let previousVolet = "";

  sections.forEach(section => {
    if (section.volet !== previousVolet) {
      const volet = document.createElement("div");
      volet.className = "volet-heading";
      volet.textContent = section.volet;
      root.appendChild(volet);
      previousVolet = section.volet;
    }

    const container = document.createElement("div");
    container.className = "section";

    const heading = document.createElement("h2");
    heading.className = "section-title";
    heading.textContent = section.title;
    container.appendChild(heading);

    section.groups.forEach(group => {
      addSubsection(container, group.title, group.fields);
    });

    if (container.querySelector(".field")) {
      root.appendChild(container);
    }
  });

  // VOLET 2 : INDICATEURS
  const volet2 = document.createElement("div");
  volet2.className = "volet-heading";
  volet2.textContent = "VOLET 2 · INDICATEURS";
  root.appendChild(volet2);

  addMetrics(root, "9 · Financements externes additionnels", [
    ["Financement public", "Financement_externe_additionnel_PUBLIC"],
    ["Financement international", "Financement_externe_additionnel_INTERNATIONAL"]
  ]);

  addSection(root, "10. Projets européens et internationaux", [
    ["Projets ERC", "Projets_soumis_retenus_au_Conseil_europeen_de_la_recherche_"],
    ["Projets HORIZON Europe", "Projets_soumis_retenus_dans_le_cadre_des_appels_HORIZON_Europe"]
  ]);

  addMetrics(root, "11 · Mobilité et formation", [
    ["Personnes physiques mobilisées", "Personnes_physiques_mobilisees_dans_l_annee"],
    ["Dont femmes", "Dont_femmes"],
    ["ETPT tous genres confondus", "ETPT_tous_genres_confondus"],
    ["Mobilité inférieure à 6 mois", "Mobilite_strictement_inferieure_a_6_mois"],
    ["Mobilité supérieure ou égale à 6 mois", "Mobilite_strictement_superieure_ou_egale_a_6_mois"],
    ["Mobilité vers consortium inférieure à 6 mois", "Mobilite_strictement_inferieure_a_6_mois_vers_consortium_"],
    ["Mobilité vers consortium supérieure ou égale à 6 mois", "Mobilite_strictement_superieure_ou_egale_a_6_mois_vers_consortium_"]
  ]);

  addMetrics(root, "12 · Formation continue", [
    ["Licence / Bac +3", "Licence_ou_Bac_3_formation_continue_"],
    ["Master / Bac +5", "Master_ou_Bac_5_formation_continue_"],
    ["Doctorat / Bac +8", "Doctorat_ou_Bac_8_formation_continue_"]
  ]);

  addMetrics(root, "13 · Activités de valorisation", [
    ["Sensibilisation", "Sensibilisation"],
    ["Intermédiaire", "Intermediaire"],
    ["Expert", "Expert"],
    ["Participation à des comités", "Nombre_de_participation_a_des_comites"],
    ["Activités de conseil", "Nombre_d_activites_de_conseil"],
    ["Rapports", "Nombre_de_rapports_"],
    ["Formations proposées", "Nombre_de_formations_proposees_"],
    ["Séminaires mensuels", "Nombre_de_seminaires_mensuels_organises_en_2026"],
    ["Colloques", "Nombre_de_colloques_"],
    ["Dont colloques internationaux", "Dont_colloque_international_"],
    ["Journées d'études", "Nombre_de_journees_d_etudes_"],
    ["Conférences et tables rondes", "Nombre_de_conferences_ou_tables_rondes_"]
  ]);

  addMetrics(root, "14 · Publics cibles", [
    ["Chercheurs et enseignants-chercheurs", "Chercheurs_et_enseignants_chercheurs"],
    ["Doctorants", "Doctorants"],
    ["Étudiants", "Etudiants"],
    ["Personnels support", "Personnels_support_"],
    ["Acteurs publics", "Acteurs_publics"],
    ["Institutions patrimoniales", "Membres_d_institutions_patrimoniales"],
    ["Professionnels", "Professionnels"],
    ["Grand public", "Grand_public_tout_public"]
  ]);

  // Masquer les volets sans contenu
  root.querySelectorAll(".volet-heading").forEach(heading => {
    let next = heading.nextElementSibling;
    let visible = false;

    while (next && !next.classList.contains("volet-heading")) {
      if (next.querySelector(".field, .metric")) visible = true;
      next = next.nextElementSibling;
    }

    if (!visible) heading.remove();
  });
}

grist.ready({
  requiredAccess: "read table"
});

grist.onRecord(function(record) {
  console.log("SPHINX - Nouveau record reçu :", record);

  if (!record) {
    $("report-content").innerHTML = `
      <div class="empty">
        <span>◈</span>
        <p>Aucun programme sélectionné.</p>
      </div>
    `;
    $("author").textContent = "";
    return;
  }

  console.log("SPHINX - Mise à jour de la fiche");

  renderReport(record);
});
