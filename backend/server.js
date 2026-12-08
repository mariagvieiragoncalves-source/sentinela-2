const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.use(express.static(path.join(__dirname, "../frontend")));

const DB_FILE = path.join(__dirname, "db.json");

// Banco de dados
function readDB() {
if (!fs.existsSync(DB_FILE)) {
const initial = {
usuarios: [],
pacientes: [],
triagens: [],
consultas: [],
estoque: [],
entradasEstoque: []
};

fs.writeFileSync(
DB_FILE,
JSON.stringify(initial, null, 2)
);

return initial;
}

const db = JSON.parse(
fs.readFileSync(DB_FILE, "utf8")
);

db.usuarios ||= [];
db.pacientes ||= [];
db.triagens ||= [];
db.consultas ||= [];
db.estoque ||= [];
db.entradasEstoque ||= [];

return db;
}

function writeDB(db) {
fs.writeFileSync(
DB_FILE,
JSON.stringify(db, null, 2)
);
}

function gerarId(lista) {
return Math.max(
0,
...lista.map(x => Number(x.id) || 0)
) + 1;
}

function registroHistorico(db, item) {
db.entradasEstoque.unshift({
id: gerarId(db.entradasEstoque),
...item,
data: new Date().toISOString()
});
}

// Status do servidor
app.get("/status", (req, res) => {
res.json({
ok: true,
message: "Hospital server online"
});
});

// Cadastro de usuários
app.post("/usuarios", (req, res) => {
const { usuario, senha, tipo } = req.body;

if (!usuario || !senha || !tipo) {
return res.status(400).json({
erro: "Preencha todos os campos."
});
}

const tipos = [
"admin",
"triagem",
"medico",
"enfermeiro",
"atendimento",
"almoxarifado"
];

if (!tipos.includes(tipo)) {
return res.status(400).json({
erro: "Setor inválido."
});
}

const db = readDB();

const existe = db.usuarios.some(
u => u.usuario.toLowerCase() ===
String(usuario).trim().toLowerCase()
);

if (existe) {
return res.status(409).json({
erro: "Esse usuário já está cadastrado."
});
}

db.usuarios.push({
usuario: String(usuario).trim(),
senha,
tipo
});

writeDB(db);

res.status(201).json({
mensagem: "Usuário cadastrado!"
});
});

// Listar usuários
app.get("/usuarios", (req, res) => {
const usuarios = readDB().usuarios.map(
({ usuario, tipo }) => ({ usuario, tipo })
);

res.json(usuarios);
});

// Excluir usuário
app.delete("/usuarios/:usuario", (req, res) => {
const nomeUsuario = decodeURIComponent(req.params.usuario);

const db = readDB();

const idx = db.usuarios.findIndex(
u => u.usuario.toLowerCase() === nomeUsuario.toLowerCase()
);

if (idx === -1) {
return res.status(404).json({
erro: "Usuário não encontrado."
});
}

db.usuarios.splice(idx, 1);

writeDB(db);

res.json({
mensagem: "Usuário excluído com sucesso!"
});
});


// Login
app.post("/login", (req, res) => {
const db = readDB();
const { usuario, senha } = req.body;

const user = db.usuarios.find(
u =>
u.usuario.toLowerCase() ===
String(usuario || "").trim().toLowerCase() &&
u.senha === senha
);

if (!user) {
return res.status(401).json({
erro: "Usuário ou senha inválidos."
});
}

res.json({
usuario: user.usuario,
tipo: user.tipo
});
});

// Atendimento
app.post("/atendimento", (req, res) => {
const { nome, cpf, tipo } = req.body;

if (!nome || !cpf || !tipo) {
return res.status(400).json({
erro: "Preencha nome, CPF e tipo de atendimento."
});
}

const db = readDB();

const paciente = {
id: gerarId(db.pacientes),
nome: String(nome).trim(),
cpf: String(cpf).trim(),
tipo,
status: "triagem",
createdAt: new Date().toISOString()
};

db.pacientes.push(paciente);

writeDB(db);

res.status(201).json(paciente);
});

// Listar pacientes
app.get("/pacientes", (req, res) => {
res.json(readDB().pacientes);
});

// Triagem
app.post("/triagem", (req, res) => {
const {
nome,
sintoma,
temperatura,
alergia,
observacao,
risco,
pacienteId
} = req.body;

if (!nome || !sintoma) {
return res.status(400).json({
erro: "Informe o nome e o sintoma."
});
}

const db = readDB();
const temp = Number(temperatura);

let classificacao = risco || "verde";

if (
Number.isFinite(temp) &&
temperatura !== "" &&
temp >= 39
) {
classificacao = "vermelho";
} else if (
Number.isFinite(temp) &&
temperatura !== "" &&
temp >= 38 &&
classificacao !== "vermelho"
) {
classificacao = "amarelo";
}

const triagem = {
id: gerarId(db.triagens),
pacienteId: pacienteId
? Number(pacienteId)
: null,
nome: String(nome).trim(),
sintoma,
temperatura:
Number.isFinite(temp) && temperatura !== ""
? temp
: null,
alergia: alergia || "",
observacao: observacao || "",
risco: classificacao,
status: "aguardando_medico",
createdAt: new Date().toISOString()
};

db.triagens.push(triagem);

if (pacienteId) {
const p = db.pacientes.find(
p => p.id === Number(pacienteId)
);

if (p) {
p.status = "aguardando_medico";
}
}

writeDB(db);

res.status(201).json(triagem);
});

// Listar triagens
app.get("/triagens", (req, res) => {
res.set("Cache-Control", "no-store");
res.json(readDB().triagens);
});

// Lista de medicações
app.get("/lista-medicacoes", (req, res) => {
res.json([
"Dipirona",
"Paracetamol",
"Ibuprofeno",
"Amoxicilina",
"Azitromicina",
"Loratadina",
"Omeprazol",
"Buscopan",
"Dramin",
"Soro fisiológico"
]);
});

// Consulta médica
app.post("/consulta", (req, res) => {
const {
triagemId,
paciente,
diagnostico,
medicacao,
obs
} = req.body;

if (
triagemId == null ||
!paciente ||
!medicacao
) {
return res.status(400).json({
erro: "Selecione um paciente e informe a medicação."
});
}

const db = readDB();

const idx = db.triagens.findIndex(
t => t.id === Number(triagemId)
);

if (idx < 0) {
return res.status(404).json({
erro: "Triagem não encontrada."
});
}

const triagem = db.triagens[idx];

if (triagem.nome !== paciente) {
return res.status(400).json({
erro: "O paciente não corresponde à triagem selecionada."
});
}

const consulta = {
id: gerarId(db.consultas),
triagemId: triagem.id,
pacienteId: triagem.pacienteId || null,
paciente: triagem.nome,
diagnostico: diagnostico || "",
medicacao,
obs: obs || "",
createdAt: new Date().toISOString()
};

db.triagens.splice(idx, 1);

if (triagem.pacienteId) {
const p = db.pacientes.find(
p => p.id === triagem.pacienteId
);

if (p) {
p.status = "atendido";
}
}

db.consultas.push(consulta);

writeDB(db);

res.status(201).json({
mensagem: "Consulta salva e triagem removida da lista!",
consulta
});
});

// Listar medicações/consultas
app.get("/medicacoes", (req, res) => {
res.json(readDB().consultas);
});

// ================================
// ALMOXARIFADO / ESTOQUE
// ================================

// Listar estoque
app.get("/estoque", (req, res) => {
res.set("Cache-Control", "no-store");
res.json(readDB().estoque);
});

// Cadastrar medicamento
app.post("/estoque", (req, res) => {
const {
nome,
quantidade,
unidade,
categoria,
usuario
} = req.body;

const qtd = Number(quantidade);

if (
!String(nome || "").trim() ||
!Number.isInteger(qtd) ||
qtd < 1 ||
!unidade ||
!categoria
) {
return res.status(400).json({
erro: "Preencha todos os campos corretamente."
});
}

const db = readDB();

const dup = db.estoque.some(
m =>
m.nome.toLowerCase() ===
String(nome).trim().toLowerCase() &&
m.unidade === unidade
);

if (dup) {
return res.status(409).json({
erro: "Medicamento já cadastrado. Utilize a reposição."
});
}

const med = {
id: gerarId(db.estoque),
nome: String(nome).trim(),
quantidade: qtd,
unidade,
categoria,
createdAt: new Date().toISOString()
};

db.estoque.push(med);

registroHistorico(db, {
medicamentoId: med.id,
nome: med.nome,
quantidade: qtd,
unidade,
tipo: "Cadastro inicial",
observacao: "Primeira entrada no estoque",
usuario: usuario || "Almoxarifado"
});

writeDB(db);

res.status(201).json({
mensagem: "Medicamento cadastrado!",
medicamento: med
});
});

// Reposição de estoque
app.post("/estoque/:id/entrada", (req, res) => {
const id = Number(req.params.id);
const qtd = Number(req.body.quantidade);

if (!Number.isInteger(qtd) || qtd < 1) {
return res.status(400).json({
erro: "Quantidade inválida."
});
}

const db = readDB();

const med = db.estoque.find(
m => m.id === id
);

if (!med) {
return res.status(404).json({
erro: "Medicamento não encontrado."
});
}

med.quantidade += qtd;

registroHistorico(db, {
medicamentoId: id,
nome: med.nome,
quantidade: qtd,
unidade: med.unidade,
tipo: "Reposição",
observacao: req.body.observacao || "",
usuario: req.body.usuario || "Almoxarifado"
});

writeDB(db);

res.json({
mensagem: "Reposição realizada!",
medicamento: med
});
});

// Editar estoque
app.patch("/estoque/:id", (req, res) => {
const id = Number(req.params.id);
const db = readDB();

const med = db.estoque.find(
m => m.id === id
);

if (!med) {
return res.status(404).json({
erro: "Medicamento não encontrado."
});
}

const {
ajuste,
quantidade,
nome,
categoria,
unidade
} = req.body;

if (nome !== undefined) {
if (!String(nome).trim()) {
return res.status(400).json({
erro: "Nome inválido."
});
}

med.nome = String(nome).trim();
}

if (categoria !== undefined) {
med.categoria = categoria;
}

if (unidade !== undefined) {
med.unidade = unidade;
}

let delta = 0;

if (ajuste !== undefined) {
delta = Number(ajuste);

if (!Number.isInteger(delta)) {
return res.status(400).json({
erro: "Ajuste inválido."
});
}

med.quantidade += delta;

} else if (quantidade !== undefined) {
const q = Number(quantidade);

if (!Number.isInteger(q) || q < 0) {
return res.status(400).json({
erro: "Quantidade inválida."
});
}

delta = q - med.quantidade;
med.quantidade = q;
}

if (med.quantidade < 0) {
return res.status(400).json({
erro: "O estoque não pode ficar negativo."
});
}

if (delta !== 0) {
registroHistorico(db, {
medicamentoId: id,
nome: med.nome,
quantidade: Math.abs(delta),
unidade: med.unidade,
tipo:
delta > 0
? "Ajuste de entrada"
: "Ajuste de saída",
observacao:
req.body.observacao || "Ajuste manual",
usuario:
req.body.usuario || "Almoxarifado"
});
}

writeDB(db);

res.json({
mensagem: "Estoque atualizado!",
medicamento: med
});
});

// Excluir medicamento
app.delete("/estoque/:id", (req, res) => {
const id = Number(req.params.id);
const db = readDB();

const idx = db.estoque.findIndex(
m => m.id === id
);

if (idx < 0) {
return res.status(404).json({
erro: "Medicamento não encontrado."
});
}

const removido = db.estoque[idx];

db.estoque.splice(idx, 1);

registroHistorico(db, {
medicamentoId: id,
nome: removido.nome,
quantidade: removido.quantidade,
unidade: removido.unidade,
tipo: "Exclusão de cadastro",
observacao: "Medicamento removido",
usuario:
req.body?.usuario || "Almoxarifado"
});

writeDB(db);

res.json({
mensagem: "Medicamento removido!"
});
});

// Histórico do estoque
app.get("/estoque/historico", (req, res) => {
res.set("Cache-Control", "no-store");
res.json(readDB().entradasEstoque);
});

// Chamadas para TV
let chamadaAtual = null;
let historicoChamadas = [];

app.post("/tv/chamar", (req, res) => {
const {
localTipo,
localNumero,
paciente
} = req.body;

if (!paciente || !String(paciente).trim()) {
return res.status(400).json({
erro: "Informe o nome do paciente."
});
}

const chamada = {
id: Date.now(),
localTipo: localTipo || "GUICHÊ",
localNumero: localNumero || "01",
paciente: String(paciente).trim(),
horario: new Date().toISOString()
};

chamadaAtual = chamada;

historicoChamadas.unshift(chamada);

historicoChamadas = historicoChamadas.slice(0, 10);

res.json({
mensagem: "Paciente chamado!",
chamada,
historico: historicoChamadas
});
});

// Buscar chamada da TV
app.get("/tv/chamada", (req, res) => {
res.set("Cache-Control", "no-store");

res.json({
chamada: chamadaAtual,
historico: historicoChamadas
});
});

// Iniciar servidor
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Sentinela rodando em http://localhost:" + PORT);
});
});
