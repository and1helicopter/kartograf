// Картограф → Unity: reads the meshes that Картограф itself writes into GLB files: engine/objects.glb and, for archives
// without it, terrain_preview.glb. Everything is checked before it is read or allocated; other kinds of glTF are refused.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

namespace Kartograf.UnityImport
{
    /// <summary>A mesh of the file. Its numbers are still those of glTF: metres, Y up, Z to the south.</summary>
    public sealed class GlbPart
    {
        public string name;
        public Vector3 translation;
        public int corners;   // three for each triangle
        internal List<GlbPrimitive> primitives = new List<GlbPrimitive>();
    }

    internal struct GlbView { public int offset, stride, count; }

    internal sealed class GlbPrimitive { public GlbView position, normal, colour, indices; public int indexType, corners; }

    /// <summary>The corners of a part, three for each triangle.</summary>
    public sealed class GlbTriangles { public Vector3[] position, normal; public Color32[] colour; /* gamma, of each triangle */ }

    public sealed class GlbFile
    {
        public const long MaxBytes = 1L << 30;
        private const int MaxNodes = 20000, MaxDepth = 8, MaxCorners = 24000000, MaxName = 200;
        private const float MaxMetres = 1e7f;
        private const int Float = 5126, UnsignedByte = 5121, UnsignedShort = 5123, UnsignedInt = 5125;

        private readonly byte[] _data;
        private readonly int _bin, _binLength;
        private readonly Dictionary<string, object> _json;
        private readonly List<object> _nodes;
        private readonly HashSet<int> _seen = new HashSet<int>();
        private long _corners;

        public GlbFile(byte[] data)
        {
            _data = data;
            if (data.Length < 20 || U32(0) != 0x46546C67) throw Damaged(KL.T("это не GLB", "it is not a GLB"));
            if (U32(4) != 2) throw Damaged(KL.T("неизвестная версия GLB ", "an unknown version of GLB, ") + U32(4));
            if (U32(8) != data.Length) throw Damaged(KL.T("файл обрезан", "the file is cut short"));
            long json = U32(12);
            if (U32(16) != 0x4E4F534A || 20 + json > data.Length) throw Damaged(KL.T("нет описания модели", "the description of the model is missing"));
            long bin = 20 + json;
            if (bin + 8 <= data.Length)
            {
                long length = U32((int)bin);
                if (U32((int)bin + 4) != 0x004E4942 || bin + 8 + length > data.Length) throw Damaged(KL.T("данные модели обрезаны", "the data of the model is cut short"));
                _bin = (int)bin + 8;
                _binLength = (int)length;
            }
            _json = KJson.ParseObject(Encoding.UTF8.GetString(data, 20, (int)json));
            _nodes = Items(_json, "nodes");
            if (_nodes.Count > MaxNodes) throw Damaged(KL.T("слишком много узлов: ", "too many nodes: ") + _nodes.Count);
        }

        /// <summary>The meshes of a node of the scene and of the nodes below it. Only what has vertex colours counts: a map may be
        /// called like the node, and its terrain has a picture instead.</summary>
        public List<GlbPart> Parts(string root)
        {
            var found = new List<GlbPart>();
            var scenes = Items(_json, "scenes");
            if (scenes.Count == 0) return found;
            foreach (var index in Items(Record(scenes[0]), "nodes"))
            {
                int node = Index(index, _nodes.Count);
                object name;
                if (Record(_nodes[node]).TryGetValue("name", out name) && name as string == root) Collect(node, Vector3.zero, 0, found);
            }
            return found;
        }

        private void Collect(int index, Vector3 parent, int depth, List<GlbPart> found)
        {
            // a node belongs to one parent, so a second meeting is a circle or a shared node
            if (depth > MaxDepth || !_seen.Add(index)) throw Damaged(KL.T("узлы ссылаются друг на друга по кругу", "the nodes refer to one another in a circle"));
            var node = Record(_nodes[index]);
            foreach (var key in new[] { "matrix", "rotation", "scale", "skin" })
                if (node.ContainsKey(key)) throw Damaged(KL.T("неожиданное поле узла ", "an unexpected field of a node, ") + key);
            var place = parent + Translation(node);
            object mesh, name;
            if (node.TryGetValue("mesh", out mesh))
            {
                var part = ReadMesh(mesh);
                if (part != null)
                {
                    node.TryGetValue("name", out name);
                    string own = name as string ?? "";
                    part.name = own.Length > MaxName ? own.Substring(0, MaxName) : own;
                    part.translation = place;
                    found.Add(part);
                }
            }
            foreach (var child in Items(node, "children")) Collect(Index(child, _nodes.Count), place, depth + 1, found);
        }

        private static Vector3 Translation(Dictionary<string, object> node)
        {
            var values = Items(node, "translation");
            if (values.Count == 0) return Vector3.zero;
            if (values.Count != 3) throw Damaged(KL.T("неверное место узла", "a wrong place of a node"));
            return Checked(new Vector3(Number(values[0]), Number(values[1]), Number(values[2])), MaxMetres);
        }

        private GlbPart ReadMesh(object index)
        {
            var meshes = Items(_json, "meshes");
            var part = new GlbPart();
            foreach (var item in Items(Record(meshes[Index(index, meshes.Count)]), "primitives"))
            {
                var primitive = Record(item);
                object attributes, mode, indices, unused;
                if (primitive.TryGetValue("mode", out mode) && Number(mode) != 4) throw Damaged(KL.T("модель не из треугольников", "the model is not made of triangles"));
                if (!primitive.TryGetValue("attributes", out attributes)) throw Damaged(KL.T("нет вершин", "the vertices are missing"));
                var fields = Record(attributes);
                if (!fields.TryGetValue("COLOR_0", out unused)) continue;
                var one = new GlbPrimitive { position = View(fields, "POSITION"), normal = View(fields, "NORMAL"), colour = View(fields, "COLOR_0") };
                int vertices = one.position.count;
                if (one.normal.count != vertices || one.colour.count != vertices) throw Damaged(KL.T("у вершин разное число данных", "the vertices have different amounts of data"));
                one.corners = vertices;
                if (primitive.TryGetValue("indices", out indices)) { one.indices = Accessor(indices, true, out one.indexType); one.corners = one.indices.count; }
                if (one.corners % 3 != 0) throw Damaged(KL.T("неполный треугольник", "an incomplete triangle"));
                _corners += one.corners;
                if (_corners > MaxCorners) throw Damaged(KL.T("слишком много вершин", "too many vertices"));
                part.corners += one.corners;
                part.primitives.Add(one);
            }
            return part.corners > 0 ? part : null;
        }

        private GlbView View(Dictionary<string, object> attributes, string name)
        {
            object index; int type;
            if (!attributes.TryGetValue(name, out index)) throw Damaged(KL.T("у вершин нет ", "the vertices lack ") + name);
            return Accessor(index, false, out type);
        }

        /// <summary>Where the values of an accessor lie in the file; all of them are inside it.</summary>
        private GlbView Accessor(object index, bool isIndices, out int type)
        {
            var accessors = Items(_json, "accessors");
            var accessor = Record(accessors[Index(index, accessors.Count)]);
            type = Whole(accessor, "componentType", 0);
            int count = Whole(accessor, "count", 0);
            object shape;
            accessor.TryGetValue("type", out shape);
            bool isKnown = isIndices
                ? shape as string == "SCALAR" && (type == UnsignedByte || type == UnsignedShort || type == UnsignedInt)
                : shape as string == "VEC3" && type == Float;
            if (!isKnown || accessor.ContainsKey("sparse") || !accessor.ContainsKey("bufferView")) throw Damaged(KL.T("незнакомый вид данных", "an unknown kind of data"));
            int size = !isIndices ? 12 : type == UnsignedInt ? 4 : type == UnsignedShort ? 2 : 1;

            var views = Items(_json, "bufferViews");
            var view = Record(views[Index(accessor["bufferView"], views.Count)]);
            long offset = Whole(view, "byteOffset", 0), length = Whole(view, "byteLength", 0), from = Whole(accessor, "byteOffset", 0);
            int stride = Whole(view, "byteStride", size);
            bool isInside = Whole(view, "buffer", 0) == 0 && stride >= size && stride <= 252 && count > 0 && offset + length <= _binLength
                && from + (count - 1L) * stride + size <= length;
            if (!isInside) throw Damaged(KL.T("данные выходят за пределы файла", "the data goes beyond the file"));
            return new GlbView { offset = (int)(_bin + offset + from), stride = stride, count = count };
        }

        /// <summary>The colours of the triangles of a part, without the rest.</summary>
        public Color32[] ReadColours(GlbPart part)
        {
            var colours = new Color32[part.corners / 3];
            int at = 0;
            foreach (var primitive in part.primitives)
                for (int k = 0; k < primitive.corners; k += 3) colours[at++] = Colour(primitive, Vertex(primitive, k));
            return colours;
        }

        public GlbTriangles Read(GlbPart part)
        {
            var read = new GlbTriangles { position = new Vector3[part.corners], normal = new Vector3[part.corners], colour = ReadColours(part) };
            int at = 0;
            foreach (var primitive in part.primitives)
                for (int k = 0; k < primitive.corners; k++, at++)
                {
                    int vertex = Vertex(primitive, k);
                    read.position[at] = Checked(Vector(primitive.position, vertex), MaxMetres);
                    read.normal[at] = Checked(Vector(primitive.normal, vertex), 2f);
                }
            return read;
        }

        private int Vertex(GlbPrimitive primitive, int corner)
        {
            if (primitive.indexType == 0) return corner;
            int at = primitive.indices.offset + corner * primitive.indices.stride;
            long vertex = primitive.indexType == UnsignedInt ? U32(at) : primitive.indexType == UnsignedShort ? BitConverter.ToUInt16(_data, at) : _data[at];
            if (vertex >= primitive.position.count) throw Damaged(KL.T("треугольник ссылается на вершину, которой нет", "a triangle refers to a vertex that does not exist"));
            return (int)vertex;
        }

        private Vector3 Vector(GlbView view, int index)
        {
            int at = view.offset + index * view.stride;
            return new Vector3(BitConverter.ToSingle(_data, at), BitConverter.ToSingle(_data, at + 4), BitConverter.ToSingle(_data, at + 8));
        }

        // glTF keeps colours linear; materials take them in gamma
        private Color32 Colour(GlbPrimitive primitive, int vertex)
        {
            var linear = Checked(Vector(primitive.colour, vertex), 100f);
            return new Color(Mathf.Clamp01(linear.x), Mathf.Clamp01(linear.y), Mathf.Clamp01(linear.z), 1f).gamma;
        }

        private static Vector3 Checked(Vector3 v, float most)
        {
            // a comparison with NaN is false, so this refuses it as well
            if (Mathf.Abs(v.x) <= most && Mathf.Abs(v.y) <= most && Mathf.Abs(v.z) <= most) return v;
            throw Damaged(KL.T("недопустимое число в данных", "an impossible number in the data"));
        }

        private uint U32(int at) { return BitConverter.ToUInt32(_data, at); }

        private static InvalidDataException Damaged(string what) { return new InvalidDataException(what); }

        private static Dictionary<string, object> Record(object value)
        {
            var record = value as Dictionary<string, object>;
            if (record == null) throw Damaged(KL.T("неверное описание модели", "a wrong description of the model"));
            return record;
        }

        private static List<object> Items(Dictionary<string, object> record, string key)
        {
            object value;
            if (!record.TryGetValue(key, out value)) return new List<object>();
            var items = value as List<object>;
            if (items == null) throw Damaged(KL.T("неверное описание модели: ", "a wrong description of the model: ") + key);
            return items;
        }

        private static float Number(object value)
        {
            if (!(value is double)) throw Damaged(KL.T("неверное число в описании модели", "a wrong number in the description of the model"));
            return (float)(double)value;
        }

        private static int Whole(Dictionary<string, object> record, string key, int usual)
        {
            object value;
            if (!record.TryGetValue(key, out value)) return usual;
            if (!(value is double) || !((double)value >= 0 && (double)value <= int.MaxValue) || (double)value != Math.Floor((double)value)) throw Damaged(KL.T("неверное число в описании модели: ", "a wrong number in the description of the model: ") + key);
            return (int)(double)value;
        }

        private static int Index(object value, int count)
        {
            if (!(value is double) || !((double)value >= 0 && (double)value < count) || (double)value != Math.Floor((double)value)) throw Damaged(KL.T("ссылка на то, чего в модели нет", "a reference to what the model does not have"));
            return (int)(double)value;
        }
    }
}
