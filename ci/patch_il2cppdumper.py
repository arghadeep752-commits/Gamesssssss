#!/usr/bin/env python3
"""Make Il2CppDumper (Perfare/Il2CppDumper, pinned commit) build and run as a NativeAOT
linux-arm64 program, so the Asset Digger app can run it on a phone without a JIT.

Usage: patch_il2cppdumper.py <Il2CppDumper project dir> <ci/il2cppdumper dir>

Every replacement must match the pinned source exactly once; anything unexpected stops
the build instead of producing a subtly broken tool.

What changes, and why:
  * csproj: target net10.0 with PublishAot, invariant globalization, and keep the full
    reflection metadata of Il2CppDumper itself (it reads binary structures by walking
    the fields of its classes with reflection, in declaration order).
  * BinaryStream.ReadClass<T>: the original builds generic methods at run time
    (MakeGenericMethod), which NativeAOT cannot do for value types (e.g. byte[] header
    fields). Replaced by an equivalent non-generic reader with the same field order and
    version rules.
  * Enum underlying types: Enum.GetUnderlyingType instead of reflecting "value__".
  * JSON: config.json, script.json and stringliteral.json go through AotJson.cs
    (Utf8JsonWriter / JsonDocument) instead of reflection-based JsonSerializer.
"""
import pathlib
import shutil
import sys


def patch(path: pathlib.Path, old: str, new: str, count: int = 1) -> None:
    text = path.read_text(encoding="utf-8-sig")
    found = text.count(old)
    if found != count:
        sys.exit(f"{path.name}: expected {count} match(es) for {old[:70]!r}, found {found}")
    path.write_text(text.replace(old, new), encoding="utf-8-sig")
    print(f"patched {path.name}: {old.strip().splitlines()[0][:80]}")


def replace_between(path: pathlib.Path, start: str, end: str, new: str) -> None:
    text = path.read_text(encoding="utf-8-sig")
    a = text.find(start)
    b = text.find(end)
    if a < 0 or b < 0 or b <= a or text.count(start) != 1 or text.count(end) != 1:
        sys.exit(f"{path.name}: could not find a unique block between {start!r} and {end!r}")
    path.write_text(text[:a] + new + text[b:], encoding="utf-8-sig")
    print(f"replaced block in {path.name}: {start.strip()}")


def main() -> None:
    proj = pathlib.Path(sys.argv[1])
    extra = pathlib.Path(sys.argv[2])

    # --- project file -------------------------------------------------------------
    patch(proj / "Il2CppDumper.csproj",
          "<TargetFrameworks>net6.0;net8.0</TargetFrameworks>",
          "<TargetFramework>net10.0</TargetFramework>\n"
          "    <PublishAot>true</PublishAot>\n"
          "    <InvariantGlobalization>true</InvariantGlobalization>\n"
          "    <StripSymbols>true</StripSymbols>\n"
          "    <SuppressTrimAnalysisWarnings>true</SuppressTrimAnalysisWarnings>\n"
          "    <EnableTrimAnalyzer>false</EnableTrimAnalyzer>\n"
          "    <EnableAotAnalyzer>false</EnableAotAnalyzer>\n"
          "    <JsonSerializerIsReflectionEnabledByDefault>false</JsonSerializerIsReflectionEnabledByDefault>\n"
          "    <IlcGenerateStackTraceData>true</IlcGenerateStackTraceData>\n"
          "    <Nullable>disable</Nullable>\n"
          "    <TreatWarningsAsErrors>false</TreatWarningsAsErrors>")
    patch(proj / "Il2CppDumper.csproj",
          "<BuiltInComInteropSupport>true</BuiltInComInteropSupport>",
          "<BuiltInComInteropSupport>false</BuiltInComInteropSupport>")
    patch(proj / "Il2CppDumper.csproj",
          '<PackageReference Include="Mono.Cecil" Version="0.11.4" />',
          '<PackageReference Include="Mono.Cecil" Version="0.11.4" />\n'
          '    <TrimmerRootAssembly Include="Il2CppDumper" />\n'
          '    <TrimmerRootAssembly Include="Mono.Cecil" />')

    # --- JSON without reflection --------------------------------------------------
    shutil.copy(extra / "AotJson.cs", proj / "AotJson.cs")
    patch(proj / "Program.cs",
          "config = JsonSerializer.Deserialize<Config>(File.ReadAllText(AppDomain.CurrentDomain.BaseDirectory + @\"config.json\"));",
          "config = AotJson.ReadConfig(File.ReadAllText(AppDomain.CurrentDomain.BaseDirectory + @\"config.json\"));")
    patch(proj / "Outputs" / "StructGenerator.cs",
          "File.WriteAllText(outputDir + \"stringliteral.json\", JsonSerializer.Serialize(stringLiterals, jsonOptions), new UTF8Encoding(false));",
          "AotJson.WriteStringLiterals(outputDir + \"stringliteral.json\", json.ScriptString);")
    patch(proj / "Outputs" / "StructGenerator.cs",
          "File.WriteAllText(outputDir + \"script.json\", JsonSerializer.Serialize(json, jsonOptions));",
          "AotJson.WriteScriptJson(outputDir + \"script.json\", json);")

    # --- enum underlying type -----------------------------------------------------
    patch(proj / "Il2Cpp" / "Metadata.cs",
          'var e = fieldType.GetField("value__").FieldType;',
          "var e = Enum.GetUnderlyingType(fieldType);")

    # --- non-generic structure reader ---------------------------------------------
    replace_between(proj / "IO" / "BinaryStream.cs",
                    "        public T ReadClass<T>() where T : new()",
                    "        public T[] ReadClassArray<T>(long count) where T : new()",
                    READ_CLASS)


READ_CLASS = '''        public T ReadClass<T>() where T : new()
        {
            var type = typeof(T);
            if (type.IsPrimitive)
            {
                return (T)ReadPrimitive(type);
            }
            return (T)ReadClassObject(type);
        }

        // Same rules as the original generic reader (fields in declaration order, skipped
        // when outside their [Version] range), without run-time generic instantiation.
        private object ReadClassObject(Type type)
        {
            if (type.IsPrimitive)
            {
                return ReadPrimitive(type);
            }
            var t = Activator.CreateInstance(type);
            foreach (var i in type.GetFields())
            {
                if (i.IsStatic || i.IsLiteral)
                {
                    continue;
                }
                if (!attributeCache.TryGetValue(i, out var versionAttributes))
                {
                    if (Attribute.IsDefined(i, typeof(VersionAttribute)))
                    {
                        versionAttributes = i.GetCustomAttributes<VersionAttribute>().ToArray();
                        attributeCache.Add(i, versionAttributes);
                    }
                }
                if (versionAttributes?.Length > 0)
                {
                    var read = false;
                    foreach (var versionAttribute in versionAttributes)
                    {
                        if (Version >= versionAttribute.Min && Version <= versionAttribute.Max)
                        {
                            read = true;
                            break;
                        }
                    }
                    if (!read)
                    {
                        continue;
                    }
                }
                var fieldType = i.FieldType;
                if (fieldType.IsPrimitive)
                {
                    i.SetValue(t, ReadPrimitive(fieldType));
                }
                else if (fieldType.IsEnum)
                {
                    var e = Enum.GetUnderlyingType(fieldType);
                    i.SetValue(t, Enum.ToObject(fieldType, ReadPrimitive(e)));
                }
                else if (fieldType.IsArray)
                {
                    var length = i.GetCustomAttribute<ArrayLengthAttribute>().Length;
                    var elementType = fieldType.GetElementType();
                    if (elementType == typeof(byte))
                    {
                        i.SetValue(t, ReadBytes(length));
                    }
                    else if (elementType == typeof(ushort))
                    {
                        var values = new ushort[length];
                        for (var k = 0; k < length; k++)
                        {
                            values[k] = ReadUInt16();
                        }
                        i.SetValue(t, values);
                    }
                    else
                    {
                        var values = Array.CreateInstance(elementType, length);
                        for (var k = 0; k < length; k++)
                        {
                            values.SetValue(ReadClassObject(elementType), k);
                        }
                        i.SetValue(t, values);
                    }
                }
                else
                {
                    i.SetValue(t, ReadClassObject(fieldType));
                }
            }
            return t;
        }

'''

if __name__ == "__main__":
    main()
