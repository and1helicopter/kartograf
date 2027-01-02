// Картограф → Unity: the plants of groves with rules or edits, each where the editor has it (engine/plants.bin).
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

namespace Kartograf.UnityImport
{
    /// <summary>A plant in the metres of the scene. turn: radians as Unity turns; rank and tint: 0 to 1.</summary>
    public struct KPlant { public float x, z, turn, size, rank, tint; public int species, variant; public bool isByHand; }

    public sealed class KPlants
    {
        public const int Shrub = 4;             // the species after the four trees
        private const string FileName = "plants.bin";
        private const int MaxCount = 500000;    // MOST_PLANT_RECORDS of the editor
        private const int Head = 16, Record = 16, Kinds = 15, Variants = 3;
        private const float SizeSteps = 3000f, Slack = 0.5f;
        private const string Exact = "exact";
        private static readonly uint[] CrcTable = MakeCrcTable();

        public KPlant[] plants = new KPlant[0];
        private readonly HashSet<int> _exact = new HashSet<int>(); // places in veg_zones, from 0
        private readonly KGroveMap _map;

        private KPlants(KWorld world, float size) { _map = new KGroveMap(world.veg_zones ?? new KVegZone[0], size); }

        /// <summary>Whether the archive was made by a Картограф that writes the plants of groves.</summary>
        public static bool HasData(KWorld world) { return world.plants != null && world.plants.version >= 1; }

        /// <summary>Reads the file. When it cannot be trusted, all groves are left to their density and the import goes on.</summary>
        /// <param name="scale">metres of the scene for one of the file</param>
        public static KPlants Load(KExport ex, float size, float scale, StringBuilder log)
        {
            var made = new KPlants(ex.world, size);
            var about = ex.world.plants;
            var groves = about.zones ?? new KGroveState[0];
            try
            {
                made.plants = ReadAll(ex, size, scale);
                foreach (var grove in groves) if (grove.state == Exact) made._exact.Add(NumberOf(grove, ex.world) - 1);
            }
            catch (Exception e)
            {
                made.plants = new KPlant[0];
                made._exact.Clear();
                string text = KL.T("Растения рощ не прочитаны: ", "The plants of groves were not read: ") + FileName + " — " + e.Message.TrimEnd('.')
                    + KL.T(". Рощи (" + groves.Length + ") засажены случайно, по их густоте: правила и ручные правки не применены, в файле было растений: ",
                        ". The groves (" + groves.Length + ") are planted at random by their density: rules and edits by hand are not applied; the file had plants: ") + about.count;
                Debug.LogWarning("[Картограф] " + text);
                log.Append(text + ". ");
                return made;
            }
            made.Report(log, groves.Length);
            return made;
        }

        private static int NumberOf(KGroveState grove, KWorld world)
        {
            int count = world.veg_zones != null ? world.veg_zones.Length : 0;
            if (grove.index < 1 || grove.index > count) throw new InvalidDataException(KL.T("в world.json неверный номер рощи ", "world.json has a wrong number of a grove, ") + grove.index);
            return grove.index;
        }

        private void Report(StringBuilder log, int groves)
        {
            if (groves == 0) return;
            int byHand = 0;
            foreach (var plant in plants) if (plant.isByHand) byHand++;
            log.Append(KL.T("Рощ, где каждое растение на своём месте: ", "Groves with every plant in its place: ") + _exact.Count
                + KL.T(", растений ", ", plants ") + plants.Length + KL.T(", из них посажено вручную ", ", put by hand ") + byHand + ". ");
            if (groves > _exact.Count)
                log.Append(KL.T("Рощ только по густоте: ", "Groves by density alone: ") + (groves - _exact.Count)
                    + KL.T(" — они сверх предела экспорта, правила и убранные вручную деревья в них не применены. ", ": they were over the limit of the export, and rules and trees removed by hand are not applied in them. "));
        }

        // ---------- what grows where ----------

        public int ZoneAt(float x, float z) { return _map.TopAt(x, z); }
        /// <summary>Whether every plant of a place is known, so that nothing may be put there at random.</summary>
        public bool IsExactAt(float x, float z) { return _exact.Count > 0 && _exact.Contains(_map.TopAt(x, z)); }
        /// <summary>The same for all of a square.</summary>
        public bool IsExactSquare(float x, float z, float side)
        {
            return IsExactAt(x + side / 2f, z + side / 2f) && IsExactAt(x, z) && IsExactAt(x + side, z) && IsExactAt(x, z + side) && IsExactAt(x + side, z + side);
        }

        // ---------- the file ----------

        private static KPlant[] ReadAll(KExport ex, float size, float scale)
        {
            var about = ex.world.plants;
            if (string.IsNullOrEmpty(about.file))
            {
                if (about.count > 0) throw new InvalidDataException(KL.T("в world.json нет имени файла", "world.json does not name the file"));
                return new KPlant[0];
            }
            if (about.file != FileName) throw new InvalidDataException(KL.T("в world.json неожиданное имя файла", "world.json names an unexpected file"));
            if (!ex.Has(FileName)) throw new FileNotFoundException(KL.T("файла нет в архиве; архив «только изменения» сначала распакуйте поверх прежнего пакета", "the file is not in the archive; unpack an archive with changes alone over the earlier package first"));
            if (about.count < 1 || about.count > MaxCount) throw new InvalidDataException(KL.T("недопустимое число растений: ", "a number of plants that is not allowed: ") + about.count);
            if (ex.Size(FileName) != Head + (long)about.count * Record) throw new InvalidDataException(KL.T("размер файла не тот, что следует из world.json", "the size of the file is not what world.json says"));
            var data = ex.Read(FileName);
            if (Crc(data) != (uint)about.crc32) throw new InvalidDataException(KL.T("файл повреждён или остался от другого экспорта", "the file is damaged or left from another export"));
            if (data[0] != 'K' || data[1] != 'P' || data[2] != 'L' || data[3] != 'T' || BitConverter.ToUInt32(data, 4) != 1) throw new InvalidDataException(KL.T("неизвестный вид файла", "an unknown kind of file"));
            if (BitConverter.ToUInt32(data, 8) != about.count) throw new InvalidDataException(KL.T("число растений не то, что в world.json", "the number of plants is not that of world.json"));
            var plants = new KPlant[about.count];
            for (int k = 0; k < plants.Length; k++) plants[k] = ReadOne(data, Head + k * Record, size, scale);
            return plants;
        }

        /// <summary>
        /// The place where the axes change for plants, as KObjectsBuilder.Turned does it for meshes: the file has Z to the south from
        /// the north-west corner, the scene has it to the north from the south-west one.
        /// The editor turns a plant by (x cos a - z sin a, x sin a + z cos a), from east towards south: clockwise as seen from above.
        /// Mirroring Z turns that matrix into the one of a rotation by +a around Unity's Y axis, which also goes clockwise from above
        /// (north, east, south). So the mirror is in the change of axes already, and the number of the turn stays as it is.
        /// </summary>
        private static KPlant ReadOne(byte[] data, int at, float size, float scale)
        {
            float x = BitConverter.ToSingle(data, at) * scale, south = BitConverter.ToSingle(data, at + 4) * scale;
            int kind = data[at + 12], steps = BitConverter.ToUInt16(data, at + 10);
            if (!(x >= -Slack && south >= -Slack && x <= size + Slack && south <= size + Slack)) throw new InvalidDataException(KL.T("растение за краем карты", "a plant beyond the edge of the map"));
            if (kind >= Kinds || steps == 0) throw new InvalidDataException(KL.T("неизвестный вид растения", "an unknown kind of plant"));
            return new KPlant
            {
                x = Mathf.Clamp(x, 0f, size), z = Mathf.Clamp(size - south, 0f, size),
                turn = BitConverter.ToUInt16(data, at + 8) / 65536f * 2f * Mathf.PI, size = steps / SizeSteps,
                species = kind / Variants, variant = kind % Variants, isByHand = (data[at + 13] & 1) != 0,
                rank = data[at + 14] / 255f, tint = data[at + 15] / 255f,
            };
        }

        private static uint[] MakeCrcTable()
        {
            var table = new uint[256];
            for (uint n = 0; n < 256; n++)
            {
                uint c = n;
                for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
                table[n] = c;
            }
            return table;
        }
        private static uint Crc(byte[] data)
        {
            uint c = 0xFFFFFFFFu;
            foreach (byte b in data) c = CrcTable[(c ^ b) & 255] ^ (c >> 8);
            return c ^ 0xFFFFFFFFu;
        }
    }
}
