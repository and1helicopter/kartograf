#!/usr/bin/env node
// Compiles the Unity importer (unity/Assets/Kartograf, Editor and Runtime) against the libraries of an installed Unity
// editor, without opening Unity: a syntax or type error shows up here in half a minute.
//
//   node tools/check-unity.js
//
// Needs the .NET SDK (`dotnet`) and a Unity editor. The editor is looked for in UNITY_MANAGED (the folder
// …/Editor/Data/Managed/UnityEngine) and then in the Unity Hub folders; the newest one found is used.
// The importer reaches URP only through reflection and the new input system only under ENABLE_INPUT_SYSTEM, so the
// core libraries are enough. This checks that the code compiles; it does not run an import.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), {spawnSync} = require('child_process');
const ROOT = path.resolve(__dirname, '..'), SRC = path.join(ROOT, 'unity', 'Assets', 'Kartograf');

function findManaged(){
  if (process.env.UNITY_MANAGED && fs.existsSync(process.env.UNITY_MANAGED)) return process.env.UNITY_MANAGED;
  const hubs = [['C:/Program Files/Unity/Hub/Editor', 'Editor/Data/Managed/UnityEngine'], ['/Applications/Unity/Hub/Editor', 'Unity.app/Contents/Managed/UnityEngine'], [path.join(os.homedir(), 'Unity/Hub/Editor'), 'Editor/Data/Managed/UnityEngine']];
  for (const [hub, rel] of hubs) {
    if (!fs.existsSync(hub)) continue;
    const found = fs.readdirSync(hub).sort().reverse().map(v => path.join(hub, v, rel)).find(p => fs.existsSync(path.join(p, 'UnityEngine.CoreModule.dll')));
    if (found) return found;
  }
  return null;
}

const managed = findManaged();
if (!managed) { console.error('no Unity editor found: install one with Unity Hub or set UNITY_MANAGED to …/Editor/Data/Managed/UnityEngine'); process.exit(2); }
if (spawnSync('dotnet', ['--version'], {encoding: 'utf8', shell: true}).status !== 0) { console.error('the .NET SDK is not installed: `dotnet` is needed for this check'); process.exit(2); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kartograf-unity-check-')), fwd = (p) => p.split(path.sep).join('/');
fs.writeFileSync(path.join(dir, 'check.csproj'), `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>netstandard2.1</TargetFramework>
    <LangVersion>9.0</LangVersion>
    <EnableDefaultCompileItems>false</EnableDefaultCompileItems>
    <GenerateAssemblyInfo>false</GenerateAssemblyInfo>
    <NoWarn>CS0618;CS0649;CS0414;CS0169</NoWarn>
    <DefineConstants>UNITY_EDITOR</DefineConstants>
  </PropertyGroup>
  <ItemGroup>
    <Compile Include="${fwd(SRC)}/Editor/*.cs" />
    <Compile Include="${fwd(SRC)}/Runtime/*.cs" />
    <Reference Include="${fwd(managed)}/*.dll" Private="false" />
  </ItemGroup>
</Project>
`);
const r = spawnSync('dotnet', ['build', path.join(dir, 'check.csproj'), '-nologo', '-v', 'q'], {encoding: 'utf8', shell: true});
const lines = [...new Set((r.stdout + r.stderr).split(/\r?\n/).filter(l => /: (error|warning) /.test(l)).map(l => l.replace(/ \[[^\]]*\]$/, '').replace(fwd(ROOT) + '/', '').replace(ROOT + path.sep, '')))];
fs.rmSync(dir, {recursive: true, force: true});
const errors = lines.filter(l => /: error /.test(l));
for (const l of lines) console.log(l);
console.log(errors.length ? `${errors.length} error(s): the importer does not compile` : `the importer compiles against ${path.basename(path.resolve(managed, '../../../..'))} (${lines.length} warning(s))`);
process.exit(errors.length ? 1 : 0);
