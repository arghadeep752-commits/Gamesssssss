// Added by Asset Digger's CI (ci/patch_il2cppdumper.py).
//
// Il2CppDumper reads config.json and writes script.json / stringliteral.json with
// reflection-based System.Text.Json, which a NativeAOT build does not support. This file
// does the same work without reflection: it reads the same config keys and writes the
// same JSON layout (same property names and order) that the IDA / Ghidra scripts expect.
using System.Collections.Generic;
using System.IO;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace Il2CppDumper
{
    static class AotJson
    {
        private static readonly JsonWriterOptions WriterOptions = new()
        {
            Indented = true,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };

        public static Config ReadConfig(string text)
        {
            var c = new Config();
            var options = new JsonDocumentOptions
            {
                AllowTrailingCommas = true,
                CommentHandling = JsonCommentHandling.Skip,
            };
            using var doc = JsonDocument.Parse(text, options);
            foreach (var p in doc.RootElement.EnumerateObject())
            {
                var kind = p.Value.ValueKind;
                if (kind == JsonValueKind.True || kind == JsonValueKind.False)
                {
                    var b = kind == JsonValueKind.True;
                    switch (p.Name)
                    {
                        case "DumpMethod": c.DumpMethod = b; break;
                        case "DumpField": c.DumpField = b; break;
                        case "DumpProperty": c.DumpProperty = b; break;
                        case "DumpAttribute": c.DumpAttribute = b; break;
                        case "DumpFieldOffset": c.DumpFieldOffset = b; break;
                        case "DumpMethodOffset": c.DumpMethodOffset = b; break;
                        case "DumpTypeDefIndex": c.DumpTypeDefIndex = b; break;
                        case "GenerateDummyDll": c.GenerateDummyDll = b; break;
                        case "GenerateStruct": c.GenerateStruct = b; break;
                        case "DummyDllAddToken": c.DummyDllAddToken = b; break;
                        case "RequireAnyKey": c.RequireAnyKey = b; break;
                        case "ForceIl2CppVersion": c.ForceIl2CppVersion = b; break;
                        case "ForceDump": c.ForceDump = b; break;
                        case "NoRedirectedPointer": c.NoRedirectedPointer = b; break;
                    }
                }
                else if (kind == JsonValueKind.Number && p.Name == "ForceVersion")
                {
                    c.ForceVersion = p.Value.GetDouble();
                }
            }
            return c;
        }

        public static void WriteStringLiterals(string path, List<ScriptString> strings)
        {
            using var fs = File.Create(path);
            using var w = new Utf8JsonWriter(fs, WriterOptions);
            w.WriteStartArray();
            foreach (var s in strings)
            {
                w.WriteStartObject();
                w.WriteString("value", s.Value);
                w.WriteString("address", $"0x{s.Address:X}");
                w.WriteEndObject();
            }
            w.WriteEndArray();
        }

        public static void WriteScriptJson(string path, ScriptJson json)
        {
            using var fs = File.Create(path);
            using var w = new Utf8JsonWriter(fs, WriterOptions);
            w.WriteStartObject();

            w.WriteStartArray("ScriptMethod");
            foreach (var m in json.ScriptMethod)
            {
                w.WriteStartObject();
                w.WriteNumber("Address", m.Address);
                WriteStringOrNull(w, "Name", m.Name);
                WriteStringOrNull(w, "Signature", m.Signature);
                WriteStringOrNull(w, "TypeSignature", m.TypeSignature);
                w.WriteEndObject();
            }
            w.WriteEndArray();

            w.WriteStartArray("ScriptString");
            foreach (var s in json.ScriptString)
            {
                w.WriteStartObject();
                w.WriteNumber("Address", s.Address);
                WriteStringOrNull(w, "Value", s.Value);
                w.WriteEndObject();
            }
            w.WriteEndArray();

            w.WriteStartArray("ScriptMetadata");
            foreach (var m in json.ScriptMetadata)
            {
                w.WriteStartObject();
                w.WriteNumber("Address", m.Address);
                WriteStringOrNull(w, "Name", m.Name);
                WriteStringOrNull(w, "Signature", m.Signature);
                w.WriteEndObject();
            }
            w.WriteEndArray();

            w.WriteStartArray("ScriptMetadataMethod");
            foreach (var m in json.ScriptMetadataMethod)
            {
                w.WriteStartObject();
                w.WriteNumber("Address", m.Address);
                WriteStringOrNull(w, "Name", m.Name);
                w.WriteNumber("MethodAddress", m.MethodAddress);
                w.WriteEndObject();
            }
            w.WriteEndArray();

            if (json.Addresses == null)
            {
                w.WriteNull("Addresses");
            }
            else
            {
                w.WriteStartArray("Addresses");
                foreach (var a in json.Addresses)
                {
                    w.WriteNumberValue(a);
                }
                w.WriteEndArray();
            }

            w.WriteEndObject();
        }

        private static void WriteStringOrNull(Utf8JsonWriter w, string name, string value)
        {
            if (value == null)
            {
                w.WriteNull(name);
            }
            else
            {
                w.WriteString(name, value);
            }
        }
    }
}
