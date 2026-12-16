import unittest
from build_osm_reference import Graph

class ReferenceTest(unittest.TestCase):
    def test_no_implicit_permission(self):
        g=Graph([-52,-20,-51,-19])
        g.add_way(1,{"highway":"primary","surface":"asphalt","hgv":"yes"},[("n1",-51.8,-19.6),("n2",-51.78,-19.6)])
        p=g.package("MS","abc","2026-12-16")
        self.assertTrue(p["referenceOnly"])
        self.assertGreater(len(p["edges"]),1)
        for e in p["edges"]:
            self.assertFalse(e["truckVerified"])
            self.assertFalse(e["unrestrictedHours"])
            self.assertTrue(2<=e["meters"]<=1000)
    def test_no_false_connection(self):
        g=Graph([-52,-20,-51,-19])
        g.add_way(2,{"highway":"primary"},[("a",-51.8,-19.6),None,("b",-51.7,-19.6)])
        self.assertEqual(g.edges,[])
    def test_nonroad_excluded(self):
        g=Graph([-52,-20,-51,-19])
        g.add_way(3,{"highway":"footway"},[("a",-51.8,-19.6),("b",-51.7,-19.6)])
        self.assertEqual(g.edges,[])
if __name__=="__main__":
    unittest.main()
